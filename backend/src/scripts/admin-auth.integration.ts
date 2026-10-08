import { decode } from "jsonwebtoken";

process.env.AUTH_RATE_LIMIT_MAX = "100";
const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const check = (name: string, passed: boolean, detail: string) => results.push({ name, passed, detail });
const responseBody = async (response: Response) => { const text = await response.text(); return text ? JSON.parse(text) : null; };

const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = "Admin-Secure-2026!";
const adminEmail = `admin-auth-${unique}@example.test`;
const customerEmail = `customer-auth-${unique}@example.test`;
const technicianEmail = `technician-auth-${unique}@example.test`;
const createdUserIds: bigint[] = [];
let createdDeviceTypeId: bigint | undefined;
let createdProblemTypeId: bigint | undefined;
let createdRequestId: bigint | undefined;

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

async function login(email: string, loginPassword: string) {
  const response = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: loginPassword }),
  });
  return { response, json: await responseBody(response) };
}

try {
  const passwordHash = await hashPassword(password);
  const [admin, customer, technician] = await prisma.$transaction([
    prisma.user.create({ data: { email: adminEmail, fullName: "Admin Integration Test", passwordHash, role: "ADMIN", status: "ACTIVE", passwordChangedAt: new Date(), emailVerifiedAt: new Date() } }),
    prisma.user.create({ data: { email: customerEmail, fullName: "Customer Integration Test", passwordHash, role: "CUSTOMER", status: "ACTIVE", passwordChangedAt: new Date(), emailVerifiedAt: new Date() } }),
    prisma.user.create({ data: { email: technicianEmail, fullName: "Technician Integration Test", passwordHash, role: "TECHNICIAN", status: "ACTIVE", passwordChangedAt: new Date(), emailVerifiedAt: new Date() } }),
  ]);
  createdUserIds.push(admin.id, customer.id, technician.id);
  await prisma.technicianProfile.create({ data: { userId: technician.id, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", baseLatitude: 16.0544, baseLongitude: 108.2022, approvedByUserId: admin.id, approvedAt: new Date() } });
  const deviceType = await prisma.deviceType.create({ data: { name: `Thiết bị Admin Test ${unique}`, isActive: true } });
  createdDeviceTypeId = deviceType.id;
  const problemType = await prisma.problemType.create({ data: { deviceTypeId: deviceType.id, name: `Sự cố Admin Test ${unique}`, estimatedDurationMinutes: 60, isActive: true } });
  createdProblemTypeId = problemType.id;
  const preferredStartAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const request = await prisma.serviceRequest.create({
    data: {
      code: `AR-${Date.now().toString().slice(-10)}`,
      customerId: customer.id,
      deviceTypeId: deviceType.id,
      problemTypeId: problemType.id,
      title: `Yêu cầu quản trị ${unique}`,
      description: "Dữ liệu tạm phục vụ kiểm thử màn hình quản trị yêu cầu",
      preferredStartAt,
      preferredEndAt: new Date(preferredStartAt.getTime() + 2 * 60 * 60 * 1000),
      estimatedDurationMinutes: 60,
      contactName: customer.fullName,
      contactPhone: "0901000000",
      addressLine: "01 Đường kiểm thử",
      city: "Đà Nẵng",
      latitude: 16.0544,
      longitude: 108.2022,
      statusHistory: { create: { toStatus: "PENDING", action: "CREATED", changedByUserId: customer.id } },
    },
  });
  createdRequestId = request.id;

  const wrongPassword = await login(adminEmail, "Wrong-Password-2026!");
  check("Admin nhập sai mật khẩu bị từ chối", wrongPassword.response.status === 401, `HTTP ${wrongPassword.response.status}`);

  const adminLogin = await login(adminEmail, password);
  const adminToken = adminLogin.json?.data?.accessToken as string | undefined;
  check("Admin đăng nhập bằng email và mật khẩu", adminLogin.response.status === 200 && adminLogin.json?.data?.user?.role === "ADMIN" && Boolean(adminToken), `HTTP ${adminLogin.response.status}; role=${adminLogin.json?.data?.user?.role}`);

  const claims = adminToken ? decode(adminToken) : null;
  const lifetime = claims && typeof claims !== "string" && claims.exp && claims.iat ? claims.exp - claims.iat : 0;
  check("Access token Admin có thời hạn 5 phút", lifetime === 300, `lifetime=${lifetime}s`);

  const adminApi = await fetch(`${base}/admin/matching-configs/active`, { headers: { authorization: `Bearer ${adminToken}` } });
  check("Admin truy cập được API quản trị", adminApi.status === 200, `HTTP ${adminApi.status}`);
  const dashboard = await fetch(`${base}/admin/dashboard`, { headers: { authorization: `Bearer ${adminToken}` } });
  const dashboardJson = await responseBody(dashboard);
  check("Dashboard Admin trả thống kê thật", dashboard.status === 200 && typeof dashboardJson?.data?.statistics?.customers === "number" && Array.isArray(dashboardJson?.data?.recentRequests), `HTTP ${dashboard.status}`);
  const technicians = await fetch(`${base}/admin/technicians?page=1&pageSize=10`, { headers: { authorization: `Bearer ${adminToken}` } });
  const techniciansJson = await responseBody(technicians);
  check("Admin đọc được danh sách kỹ thuật viên", technicians.status === 200 && Array.isArray(techniciansJson?.data?.items), `HTTP ${technicians.status}`);
  const detail = await fetch(`${base}/admin/technicians/${technician.id}`, { headers: { authorization: `Bearer ${adminToken}` } });
  check("Admin xem được chi tiết hồ sơ kỹ thuật viên", detail.status === 200, `HTTP ${detail.status}`);
  const adminRequests = await fetch(`${base}/admin/requests?search=${encodeURIComponent(unique)}&page=1&pageSize=10`, { headers: { authorization: `Bearer ${adminToken}` } });
  const adminRequestsJson = await responseBody(adminRequests);
  check("Admin tìm kiếm được danh sách yêu cầu", adminRequests.status === 200 && adminRequestsJson?.data?.items?.some((item: any) => item.id === request.id.toString()), `HTTP ${adminRequests.status}`);
  const adminRequestDetail = await fetch(`${base}/admin/requests/${request.id}`, { headers: { authorization: `Bearer ${adminToken}` } });
  const adminRequestDetailJson = await responseBody(adminRequestDetail);
  check("Admin xem được chi tiết và lịch sử yêu cầu", adminRequestDetail.status === 200 && adminRequestDetailJson?.data?.code === request.code && Array.isArray(adminRequestDetailJson?.data?.statusHistory), `HTTP ${adminRequestDetail.status}`);

  const technicianLogin = await login(technicianEmail, password);
  const technicianToken = technicianLogin.json?.data?.accessToken as string;
  const suspend = await fetch(`${base}/admin/technicians/${technician.id}/account-status`, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" }, body: JSON.stringify({ status: "BLOCKED" }) });
  check("Admin tạm ngưng kỹ thuật viên đã duyệt", suspend.status === 200, `HTTP ${suspend.status}`);
  const staleSession = await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${technicianToken}` } });
  check("Tạm ngưng vô hiệu hóa phiên KTV hiện tại", staleSession.status === 401, `HTTP ${staleSession.status}`);
  const blockedCandidate = await prisma.technicianProfile.count({ where: { userId: technician.id, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", user: { status: "ACTIVE" } } });
  check("KTV tạm ngưng bị loại khỏi điều kiện Matching", blockedCandidate === 0, `eligible=${blockedCandidate}`);
  const reopen = await fetch(`${base}/admin/technicians/${technician.id}/account-status`, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" }, body: JSON.stringify({ status: "ACTIVE" }) });
  check("Admin mở lại tài khoản kỹ thuật viên", reopen.status === 200, `HTTP ${reopen.status}`);
  const rejectApproved = await fetch(`${base}/admin/technicians/${technician.id}/approval`, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" }, body: JSON.stringify({ status: "REJECTED" }) });
  check("Không dùng từ chối cho hồ sơ đã duyệt", rejectApproved.status === 409, `HTTP ${rejectApproved.status}`);

  const customerLogin = await login(customerEmail, password);
  const customerToken = customerLogin.json?.data?.accessToken as string;
  const forbidden = await fetch(`${base}/admin/matching-configs/active`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer bị chặn khỏi API quản trị", forbidden.status === 403, `HTTP ${forbidden.status}`);
  const forbiddenDashboard = await fetch(`${base}/admin/dashboard`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer bị chặn khỏi Dashboard Admin", forbiddenDashboard.status === 403, `HTTP ${forbiddenDashboard.status}`);
  const forbiddenTechnicians = await fetch(`${base}/admin/technicians`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer bị chặn khỏi quản lý kỹ thuật viên", forbiddenTechnicians.status === 403, `HTTP ${forbiddenTechnicians.status}`);
  const forbiddenRequests = await fetch(`${base}/admin/requests`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer bị chặn khỏi quản trị yêu cầu", forbiddenRequests.status === 403, `HTTP ${forbiddenRequests.status}`);
  const users = await fetch(`${base}/admin/users?page=1&pageSize=10`, { headers: { authorization: `Bearer ${adminToken}` } });
  const usersJson = await responseBody(users);
  check("Admin đọc được danh sách khách hàng", users.status === 200 && usersJson?.data?.items?.some((item: any) => item.id === customer.id.toString()), `HTTP ${users.status}`);
  const customerDetail = await fetch(`${base}/admin/users/${customer.id}`, { headers: { authorization: `Bearer ${adminToken}` } });
  const customerDetailJson = await responseBody(customerDetail);
  check("Admin xem được chi tiết và lịch sử khách hàng", customerDetail.status === 200 && typeof customerDetailJson?.data?.statistics?.totalRequests === "number" && Array.isArray(customerDetailJson?.data?.serviceRequests), `HTTP ${customerDetail.status}`);
  const forbiddenUsers = await fetch(`${base}/admin/users`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer bị chặn khỏi quản lý người dùng", forbiddenUsers.status === 403, `HTTP ${forbiddenUsers.status}`);
  const forbiddenCustomerDetail = await fetch(`${base}/admin/users/${customer.id}`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer bị chặn khỏi chi tiết quản trị khách hàng", forbiddenCustomerDetail.status === 403, `HTTP ${forbiddenCustomerDetail.status}`);
  const blockCustomer = await fetch(`${base}/admin/users/${customer.id}/account-status`, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" }, body: JSON.stringify({ status: "BLOCKED" }) });
  check("Admin tạm khóa tài khoản khách hàng", blockCustomer.status === 200, `HTTP ${blockCustomer.status}`);
  const staleCustomerSession = await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Tạm khóa vô hiệu hóa phiên khách hàng", staleCustomerSession.status === 401, `HTTP ${staleCustomerSession.status}`);
  const reopenCustomer = await fetch(`${base}/admin/users/${customer.id}/account-status`, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" }, body: JSON.stringify({ status: "ACTIVE" }) });
  check("Admin mở lại tài khoản khách hàng", reopenCustomer.status === 200, `HTTP ${reopenCustomer.status}`);
  const cannotBlockAdmin = await fetch(`${base}/admin/users/${admin.id}/account-status`, { method: "PATCH", headers: { authorization: `Bearer ${adminToken}`, "content-type": "application/json" }, body: JSON.stringify({ status: "BLOCKED" }) });
  check("API quản lý khách hàng không thể khóa Admin", cannotBlockAdmin.status === 404, `HTTP ${cannotBlockAdmin.status}`);

  const anonymous = await fetch(`${base}/admin/matching-configs/active`);
  check("Người chưa đăng nhập bị chặn khỏi API quản trị", anonymous.status === 401, `HTTP ${anonymous.status}`);

  const auditCount = await prisma.securityAuditLog.count({ where: { userId: admin.id, eventType: "LOGIN_SUCCESS", success: true } });
  check("Đăng nhập Admin được ghi nhật ký bảo mật", auditCount === 1, `audit=${auditCount}`);
} finally {
  if (createdUserIds.length > 0) {
    if (createdRequestId) {
      await prisma.serviceRequestStatusHistory.deleteMany({ where: { serviceRequestId: createdRequestId } });
      await prisma.serviceRequest.deleteMany({ where: { id: createdRequestId } });
    }
    if (createdProblemTypeId) await prisma.problemType.deleteMany({ where: { id: createdProblemTypeId } });
    if (createdDeviceTypeId) await prisma.deviceType.deleteMany({ where: { id: createdDeviceTypeId } });
    await prisma.$transaction([
      prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } }),
      prisma.securityAuditLog.deleteMany({ where: { userId: { in: createdUserIds } } }),
      prisma.technicianProfile.deleteMany({ where: { userId: { in: createdUserIds } } }),
      prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }),
    ]);
  }
  await prisma.$disconnect();
  server.close();
}

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, cleanedUp: true, results }, null, 2));
if (failed.length > 0) process.exitCode = 1;
