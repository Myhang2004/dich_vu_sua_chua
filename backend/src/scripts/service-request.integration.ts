process.env.AUTH_RATE_LIMIT_MAX = "100";

const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");
const { createAccessToken } = await import("../shared/security/token.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const userIds: bigint[] = [];
let deviceTypeId: bigint | undefined;
let problemTypeId: bigint | undefined;

function check(name: string, passed: boolean, detail: string): void { results.push({ name, passed, detail }); }
async function json(response: Response): Promise<any> { const text = await response.text(); return text ? JSON.parse(text) : null; }

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

async function register(label: string) {
  const email = `service-request-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const response = await fetch(`${base}/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fullName: `Customer ${label}`, email, password: "Correct-Horse-2026", passwordConfirmation: "Correct-Horse-2026" }) });
  const data = await json(response);
  userIds.push(BigInt(data.data.user.id));
  return { id: data.data.user.id as string, token: data.data.accessToken as string };
}

try {
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const device = await prisma.deviceType.create({ data: { name: `Thiết bị test ${unique}` } });
  deviceTypeId = device.id;
  const problem = await prisma.problemType.create({ data: { deviceTypeId: device.id, name: `Sự cố test ${unique}`, estimatedDurationMinutes: 90 } });
  problemTypeId = problem.id;

  const customerA = await register("A");
  const customerB = await register("B");
  const passwordHash = await hashPassword("Correct-Horse-2026");
  const technician = await prisma.user.create({ data: { email: `technician-${unique}@example.com`, fullName: "Technician Test", passwordHash, role: "TECHNICIAN", passwordChangedAt: new Date() } });
  const admin = await prisma.user.create({ data: { email: `admin-${unique}@example.com`, fullName: "Admin Test", passwordHash, role: "ADMIN", passwordChangedAt: new Date() } });
  userIds.push(technician.id, admin.id);
  const technicianToken = createAccessToken({ userId: technician.id.toString(), role: "TECHNICIAN", tokenVersion: 0 });
  const adminToken = createAccessToken({ userId: admin.id.toString(), role: "ADMIN", tokenVersion: 0 });

  const validInput = {
    deviceTypeId: device.id.toString(), problemTypeId: problem.id.toString(),
    title: "Máy lạnh không làm lạnh", description: "Máy lạnh chạy nhưng không tạo ra khí lạnh.",
    priority: "URGENT", preferredStartAt: new Date(Date.now() + 3_600_000).toISOString(),
    preferredEndAt: new Date(Date.now() + 7_200_000).toISOString(), contactName: "Khách hàng A",
    contactPhone: "0912345678", addressLine: "123 Đường kiểm thử", ward: "Phường 1",
    district: "Quận 1", city: "TP Hồ Chí Minh", latitude: 10.7769, longitude: 106.7009,
  };

  const noAuth = await fetch(`${base}/service-requests`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(validInput) });
  check("Tạo yêu cầu bắt buộc đăng nhập", noAuth.status === 401, `HTTP ${noAuth.status}`);

  const createdResponse = await fetch(`${base}/service-requests`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify(validInput) });
  const created = await json(createdResponse);
  check("Customer tạo yêu cầu hợp lệ", createdResponse.status === 201, `HTTP ${createdResponse.status}`);
  check("customerId lấy từ authenticated identity", created?.data?.customerId === customerA.id, `customerId=${created?.data?.customerId}`);
  check("Trạng thái và thời lượng do server quyết định", created?.data?.status === "PENDING" && created?.data?.estimatedDurationMinutes === 90, `status=${created?.data?.status}; duration=${created?.data?.estimatedDurationMinutes}`);
  check("Tiêu đề được chuẩn hóa từ danh mục phía server", created?.data?.title === `${device.name} - ${problem.name}` && created?.data?.title !== validInput.title, `title=${created?.data?.title}`);
  const requestId = created.data.id as string;

  const massAssignment = await fetch(`${base}/service-requests`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify({ ...validInput, customerId: customerB.id, status: "COMPLETED", assignedTechnicianUserId: technician.id.toString(), estimatedDurationMinutes: 1 }) });
  check("Mass assignment bị chặn", massAssignment.status === 422, `HTTP ${massAssignment.status}`);

  const detailA = await fetch(`${base}/service-requests/${requestId}`, { headers: { authorization: `Bearer ${customerA.token}` } });
  check("Customer A đọc tài nguyên của mình", detailA.status === 200, `HTTP ${detailA.status}`);
  const detailB = await fetch(`${base}/service-requests/${requestId}`, { headers: { authorization: `Bearer ${customerB.token}` } });
  check("Customer B không đọc được tài nguyên A (IDOR)", detailB.status === 404, `HTTP ${detailB.status}`);
  const listB = await json(await fetch(`${base}/service-requests`, { headers: { authorization: `Bearer ${customerB.token}` } }));
  check("Danh sách Customer B không chứa tài nguyên A", listB?.data?.items?.length === 0, `items=${listB?.data?.items?.length}`);
  const technicianDetail = await fetch(`${base}/service-requests/${requestId}`, { headers: { authorization: `Bearer ${technicianToken}` } });
  check("Technician không được giao không đọc được job", technicianDetail.status === 404, `HTTP ${technicianDetail.status}`);
  const technicianCreate = await fetch(`${base}/service-requests`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${technicianToken}` }, body: JSON.stringify(validInput) });
  check("Technician không thể tạo request Customer", technicianCreate.status === 403, `HTTP ${technicianCreate.status}`);
  const adminDetail = await fetch(`${base}/service-requests/${requestId}`, { headers: { authorization: `Bearer ${adminToken}` } });
  check("Admin đọc được theo policy", adminDetail.status === 200, `HTTP ${adminDetail.status}`);
  const injection = await fetch(`${base}/service-requests/1%20OR%201=1`, { headers: { authorization: `Bearer ${customerA.token}` } });
  check("SQL injection trong ID bị validation chặn", injection.status === 422, `HTTP ${injection.status}`);
} finally {
  if (userIds.length > 0) {
    await prisma.serviceRequestStatusHistory.deleteMany({ where: { serviceRequest: { customerId: { in: userIds } } } });
    await prisma.serviceRequest.deleteMany({ where: { customerId: { in: userIds } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.securityAuditLog.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  if (problemTypeId) await prisma.problemType.delete({ where: { id: problemTypeId } });
  if (deviceTypeId) await prisma.deviceType.delete({ where: { id: deviceTypeId } });
  await prisma.$disconnect();
  server.close();
}

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
if (failed.length > 0) process.exitCode = 1;
