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
  const invalidDaNangLocation = await fetch(`${base}/service-requests`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify({ ...validInput, city: "Đà Nẵng", latitude: 32.2128033, longitude: 56.3784311 }) });
  check("Không cho lưu tọa độ ngoài Đà Nẵng cho địa chỉ Đà Nẵng", invalidDaNangLocation.status === 422, `HTTP ${invalidDaNangLocation.status}`);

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
  const changedStart = new Date(Date.now() + 2 * 86_400_000); const changedEnd = new Date(changedStart.getTime() + 2 * 3_600_000);
  const otherScheduleUpdate = await fetch(`${base}/service-requests/${requestId}/preferred-schedule`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerB.token}` }, body: JSON.stringify({ preferredStartAt: changedStart, preferredEndAt: changedEnd }) });
  check("Customer B không đổi được thời gian yêu cầu A", otherScheduleUpdate.status === 404, `HTTP ${otherScheduleUpdate.status}`);
  const scheduleUpdate = await fetch(`${base}/service-requests/${requestId}/preferred-schedule`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify({ preferredStartAt: changedStart, preferredEndAt: changedEnd }) });
  const scheduleUpdateJson = await json(scheduleUpdate);
  check("Customer đổi thời gian trước khi Matching", scheduleUpdate.status === 200 && scheduleUpdateJson.data.preferredStartAt === changedStart.toISOString(), `HTTP ${scheduleUpdate.status}`);
  const validLocation = { addressLine: "126 Tô Hữu", addressNote: "Gọi trước khi đến", ward: "Hòa Cường", district: "Hải Châu", city: "Đà Nẵng", latitude: 16.0359, longitude: 108.2181 };
  const otherLocationUpdate = await fetch(`${base}/service-requests/${requestId}/location`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerB.token}` }, body: JSON.stringify(validLocation) });
  check("Customer B không đổi được vị trí yêu cầu A", otherLocationUpdate.status === 404, `HTTP ${otherLocationUpdate.status}`);
  const locationUpdate = await fetch(`${base}/service-requests/${requestId}/location`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify(validLocation) });
  const locationUpdateJson = await json(locationUpdate);
  check("Customer đổi vị trí trước khi Matching", locationUpdate.status === 200 && Number(locationUpdateJson.data.latitude) === validLocation.latitude, `HTTP ${locationUpdate.status}`);
  await prisma.serviceRequest.update({ where: { id: BigInt(requestId) }, data: { status: "MATCHING" } });
  const updateWhileMatching = await fetch(`${base}/service-requests/${requestId}/preferred-schedule`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify({ preferredStartAt: changedStart, preferredEndAt: changedEnd }) });
  const changedWhileMatching=await json(updateWhileMatching);
  check("Đổi lịch khi đang Matching tăng phiên bản và vô hiệu hóa kết quả cũ", updateWhileMatching.status === 200 && changedWhileMatching.data.scheduleVersion>locationUpdateJson.data.scheduleVersion && changedWhileMatching.data.assignmentStatus==='SELECTING_PREFERRED', `HTTP ${updateWhileMatching.status}`);
  const locationWhileMatching = await fetch(`${base}/service-requests/${requestId}/location`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify(validLocation) });
  const locationAfterReschedule=await json(locationWhileMatching);
  check("Đổi vị trí sau khi đổi lịch tăng phiên bản phân công", locationWhileMatching.status === 200 && locationAfterReschedule.data.scheduleVersion>changedWhileMatching.data.scheduleVersion, `HTTP ${locationWhileMatching.status}`);
  const cancelOther = await fetch(`${base}/service-requests/${requestId}/cancel`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerB.token}` }, body: JSON.stringify({ reason: "Không còn nhu cầu sửa chữa" }) });
  check("Customer B không hủy được yêu cầu A", cancelOther.status === 404, `HTTP ${cancelOther.status}`);
  const cancelRequest = await fetch(`${base}/service-requests/${requestId}/cancel`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify({ reason: "Không còn nhu cầu sửa chữa" }) });
  const cancelJson = await json(cancelRequest);
  check("Customer hủy yêu cầu và lưu lý do", cancelRequest.status === 200 && cancelJson.data.status === "CANCELLED" && cancelJson.data.cancellationReason === "Không còn nhu cầu sửa chữa", `HTTP ${cancelRequest.status}`);
  const cancelHistory = await prisma.serviceRequestStatusHistory.findFirst({ where: { serviceRequestId: BigInt(requestId), action: "CUSTOMER_CANCELLED" } });
  check("Hủy yêu cầu được lưu lịch sử", Boolean(cancelHistory?.note), `history=${cancelHistory?.action ?? "none"}`);
  const cancelAgain = await fetch(`${base}/service-requests/${requestId}/cancel`, { method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${customerA.token}` }, body: JSON.stringify({ reason: "Tiếp tục hủy lần nữa" }) });
  check("Không thể hủy yêu cầu lần hai", cancelAgain.status === 409, `HTTP ${cancelAgain.status}`);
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
