process.env.AUTH_RATE_LIMIT_MAX = "100";

const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");
const { createAccessToken } = await import("../shared/security/token.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const userIds: bigint[] = [];
let testDeviceId: bigint | undefined;
let testProblemId: bigint | undefined;
function check(name: string, passed: boolean, detail: string) { results.push({ name, passed, detail }); }
async function json(response: Response): Promise<any> { const text = await response.text(); return text ? JSON.parse(text) : null; }

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

try {
  const devicesResponse = await fetch(`${base}/catalog/device-types`);
  const devices = await json(devicesResponse);
  const airConditioner = devices?.data?.find((item: any) => item.name === "Máy lạnh");
  check("Đọc công khai danh sách thiết bị active", devicesResponse.status === 200 && devices.data.length >= 4, `HTTP ${devicesResponse.status}; items=${devices?.data?.length}`);
  const problemsResponse = await fetch(`${base}/catalog/device-types/${airConditioner?.id}/problem-types`);
  const problems = await json(problemsResponse);
  check("Lấy sự cố theo loại thiết bị", problemsResponse.status === 200 && problems.data.some((item: any) => item.name === "Không làm lạnh"), `HTTP ${problemsResponse.status}`);

  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const passwordHash = await hashPassword("Correct-Horse-2026");
  const admin = await prisma.user.create({ data: { email: `catalog-admin-${unique}@example.com`, fullName: "Catalog Admin", passwordHash, role: "ADMIN", passwordChangedAt: new Date() } });
  userIds.push(admin.id);
  const adminToken = createAccessToken({ userId: admin.id.toString(), role: "ADMIN", tokenVersion: 0 });

  const customerEmail = `catalog-customer-${unique}@example.com`;
  const register = await fetch(`${base}/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fullName: "Catalog Customer", email: customerEmail, password: "Correct-Horse-2026", passwordConfirmation: "Correct-Horse-2026" }) });
  const registered = await json(register);
  userIds.push(BigInt(registered.data.user.id));
  const customerToken = registered.data.accessToken as string;

  const noAuth = await fetch(`${base}/admin/catalog/device-types`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `Test ${unique}` }) });
  check("Admin API bắt buộc đăng nhập", noAuth.status === 401, `HTTP ${noAuth.status}`);
  const customerDenied = await fetch(`${base}/admin/catalog/device-types`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${customerToken}` }, body: JSON.stringify({ name: `Test ${unique}` }) });
  check("Customer không thể quản trị danh mục", customerDenied.status === 403, `HTTP ${customerDenied.status}`);
  const adminOverview = await fetch(`${base}/admin/catalog`, { headers: { authorization: `Bearer ${adminToken}` } });
  const adminOverviewJson = await json(adminOverview);
  check("Admin xem được toàn bộ danh mục và sự cố", adminOverview.status === 200 && Array.isArray(adminOverviewJson.data) && Array.isArray(adminOverviewJson.data[0]?.problemTypes), `HTTP ${adminOverview.status}`);

  const createDeviceResponse = await fetch(`${base}/admin/catalog/device-types`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ name: `Thiết bị tích hợp ${unique}`, description: "Dữ liệu test" }) });
  const createdDevice = await json(createDeviceResponse);
  testDeviceId = BigInt(createdDevice.data.id);
  check("Admin tạo loại thiết bị", createDeviceResponse.status === 201, `HTTP ${createDeviceResponse.status}`);

  const massAssignment = await fetch(`${base}/admin/catalog/device-types`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ name: `Thiết bị giả ${unique}`, createdAt: "2000-01-01", id: "1" }) });
  check("Admin DTO cũng chặn mass assignment", massAssignment.status === 422, `HTTP ${massAssignment.status}`);

  const skill = await prisma.skill.findFirstOrThrow({ where: { isActive: true } });
  const createProblemResponse = await fetch(`${base}/admin/catalog/problem-types`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ deviceTypeId: createdDevice.data.id, name: `Sự cố tích hợp ${unique}`, description: "Dữ liệu test", estimatedDurationMinutes: 45, requiredSkillIds: [skill.id.toString()] }) });
  const createdProblem = await json(createProblemResponse);
  testProblemId = BigInt(createdProblem.data.id);
  check("Admin tạo loại sự cố", createProblemResponse.status === 201, `HTTP ${createProblemResponse.status}`);
  const mappingCount = await prisma.problemRequiredSkill.count({ where: { problemTypeId: testProblemId, skillId: skill.id } });
  check("Sự cố được liên kết kỹ năng phục vụ Matching", mappingCount === 1, `mappings=${mappingCount}`);

  const disableProblem = await fetch(`${base}/admin/catalog/problem-types/${createdProblem.data.id}`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ isActive: false }) });
  check("Admin vô hiệu hóa sự cố", disableProblem.status === 200 && (await json(disableProblem)).data.isActive === false, `HTTP ${disableProblem.status}`);
  const publicProblems = await json(await fetch(`${base}/catalog/device-types/${createdDevice.data.id}/problem-types`));
  check("Sự cố inactive bị ẩn khỏi API public", publicProblems.data.length === 0, `items=${publicProblems.data.length}`);

  const auditCount = await prisma.securityAuditLog.count({ where: { userId: admin.id, eventType: "ADMIN_ACTION" } });
  check("Hành động quản trị được audit thực tế", auditCount >= 3, `audit=${auditCount}`);
} finally {
  if (testProblemId) { await prisma.problemRequiredSkill.deleteMany({ where: { problemTypeId: testProblemId } }); await prisma.problemType.deleteMany({ where: { id: testProblemId } }); }
  if (testDeviceId) await prisma.deviceType.deleteMany({ where: { id: testDeviceId } });
  if (userIds.length > 0) {
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.securityAuditLog.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.$disconnect();
  server.close();
}

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
if (failed.length > 0) process.exitCode = 1;
