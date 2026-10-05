const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");
const { createAccessToken } = await import("../shared/security/token.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const userIds: bigint[] = [];
function check(name: string, passed: boolean, detail: string) { results.push({ name, passed, detail }); }
async function json(response: Response): Promise<any> { const text = await response.text(); return text ? JSON.parse(text) : null; }

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

try {
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const passwordHash = await hashPassword("Correct-Horse-2026");
  const makeUser = async (role: "CUSTOMER" | "TECHNICIAN" | "ADMIN", label: string) => prisma.user.create({ data: { email: `${label}-${unique}@example.com`, fullName: label, passwordHash, role, passwordChangedAt: new Date() } });
  const technicianA = await makeUser("TECHNICIAN", "technician-a");
  const technicianB = await makeUser("TECHNICIAN", "technician-b");
  const customer = await makeUser("CUSTOMER", "customer");
  const admin = await makeUser("ADMIN", "admin");
  userIds.push(technicianA.id, technicianB.id, customer.id, admin.id);
  const token = (user: typeof technicianA, role: "CUSTOMER" | "TECHNICIAN" | "ADMIN") => createAccessToken({ userId: user.id.toString(), role, tokenVersion: 0 });
  const techAToken = token(technicianA, "TECHNICIAN");
  const techBToken = token(technicianB, "TECHNICIAN");
  const customerToken = token(customer, "CUSTOMER");
  const adminToken = token(admin, "ADMIN");
  const auth = (value: string) => ({ "content-type": "application/json", authorization: `Bearer ${value}` });

  const customerDenied = await fetch(`${base}/technicians/me`, { headers: { authorization: `Bearer ${customerToken}` } });
  check("Customer không truy cập hồ sơ Technician", customerDenied.status === 403, `HTTP ${customerDenied.status}`);
  const missingProfile = await fetch(`${base}/technicians/me`, { headers: { authorization: `Bearer ${techAToken}` } });
  check("Hồ sơ chưa tạo trả 404", missingProfile.status === 404, `HTTP ${missingProfile.status}`);

  const massAssignment = await fetch(`${base}/technicians/me`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ baseLatitude: 10.77, baseLongitude: 106.70, approvalStatus: "APPROVED", averageRating: 5, completedJobCount: 999 }) });
  check("Chặn tự duyệt và sửa chỉ số hệ thống", massAssignment.status === 422, `HTTP ${massAssignment.status}`);
  const createA = await fetch(`${base}/technicians/me`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ bio: "Kỹ thuật viên điện lạnh", experienceYears: 5, serviceRadiusKm: 20, baseLatitude: 10.77, baseLongitude: 106.70 }) });
  const profileA = await json(createA);
  check("Technician tạo hồ sơ của chính mình", createA.status === 200 && profileA.data.approvalStatus === "PENDING", `HTTP ${createA.status}; approval=${profileA?.data?.approvalStatus}`);
  const createB = await fetch(`${base}/technicians/me`, { method: "PATCH", headers: auth(techBToken), body: JSON.stringify({ baseLatitude: 10.78, baseLongitude: 106.71 }) });
  check("Technician B tạo hồ sơ riêng", createB.status === 200, `HTTP ${createB.status}`);
  const prematureAvailable = await fetch(`${base}/technicians/me`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ workingStatus: "AVAILABLE" }) });
  check("Chưa được duyệt không thể nhận việc", prematureAvailable.status === 409, `HTTP ${prematureAvailable.status}`);

  const selfApprove = await fetch(`${base}/admin/technicians/${technicianA.id}/approval`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ status: "APPROVED" }) });
  check("Technician không thể tự duyệt", selfApprove.status === 403, `HTTP ${selfApprove.status}`);
  const approve = await fetch(`${base}/admin/technicians/${technicianA.id}/approval`, { method: "PATCH", headers: auth(adminToken), body: JSON.stringify({ status: "APPROVED" }) });
  check("Admin duyệt hồ sơ", approve.status === 200 && (await json(approve)).data.approvalStatus === "APPROVED", `HTTP ${approve.status}`);
  const available = await fetch(`${base}/technicians/me`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ workingStatus: "AVAILABLE" }) });
  check("Đã duyệt có thể chuyển AVAILABLE", available.status === 200, `HTTP ${available.status}`);

  const skillsResponse = await fetch(`${base}/skills`);
  const skills = await json(skillsResponse);
  const skillId = skills.data[0].id as string;
  check("Danh mục kỹ năng đọc được", skillsResponse.status === 200 && skills.data.length >= 4, `items=${skills.data.length}`);
  const skillMass = await fetch(`${base}/technicians/me/skills`, { method: "PUT", headers: auth(techAToken), body: JSON.stringify({ skills: [{ skillId, proficiencyLevel: "ADVANCED", experienceYears: 4, isVerified: true }] }) });
  check("Technician không thể tự xác minh kỹ năng", skillMass.status === 422, `HTTP ${skillMass.status}`);
  const replaceSkills = await fetch(`${base}/technicians/me/skills`, { method: "PUT", headers: auth(techAToken), body: JSON.stringify({ skills: [{ skillId, proficiencyLevel: "ADVANCED", experienceYears: 4 }] }) });
  const assignedSkills = await json(replaceSkills);
  check("Cập nhật kỹ năng theo chính chủ", replaceSkills.status === 200 && assignedSkills.data[0].isVerified === false, `HTTP ${replaceSkills.status}`);
  const pendingAfterSkillChange = await prisma.technicianProfile.findUniqueOrThrow({ where: { userId: technicianA.id }, select: { approvalStatus: true, workingStatus: true } });
  check("Thay đổi kỹ năng đưa hồ sơ về chờ duyệt", pendingAfterSkillChange.approvalStatus === "PENDING" && pendingAfterSkillChange.workingStatus === "OFFLINE", `approval=${pendingAfterSkillChange.approvalStatus}; working=${pendingAfterSkillChange.workingStatus}`);
  const reapprove = await fetch(`${base}/admin/technicians/${technicianA.id}/approval`, { method: "PATCH", headers: auth(adminToken), body: JSON.stringify({ status: "APPROVED" }) });
  const approvedSkillCount = await prisma.technicianSkill.count({ where: { technicianId: BigInt(profileA.data.id), isVerified: true } });
  check("Duyệt lại hồ sơ đồng thời duyệt kỹ năng", reapprove.status === 200 && approvedSkillCount === 1, `HTTP ${reapprove.status}; approvedSkills=${approvedSkillCount}`);

  const overlapSchedule = await fetch(`${base}/technicians/me/schedules`, { method: "PUT", headers: auth(techAToken), body: JSON.stringify({ schedules: [{ dayOfWeek: 1, startTime: "08:00", endTime: "12:00" }, { dayOfWeek: 1, startTime: "11:00", endTime: "15:00" }] }) });
  check("Chặn lịch làm việc chồng chéo", overlapSchedule.status === 422, `HTTP ${overlapSchedule.status}`);
  const schedule = await fetch(`${base}/technicians/me/schedules`, { method: "PUT", headers: auth(techAToken), body: JSON.stringify({ schedules: [{ dayOfWeek: 1, startTime: "08:00", endTime: "12:00" }, { dayOfWeek: 1, startTime: "13:00", endTime: "17:00" }] }) });
  check("Lưu lịch làm việc hợp lệ", schedule.status === 200 && (await json(schedule)).data.length === 2, `HTTP ${schedule.status}`);

  const startAt = new Date(Date.now() + 86_400_000);
  const endAt = new Date(startAt.getTime() + 3_600_000);
  const timeOff = await fetch(`${base}/technicians/me/time-offs`, { method: "POST", headers: auth(techAToken), body: JSON.stringify({ startAt, endAt, reason: "Việc cá nhân" }) });
  const createdTimeOff = await json(timeOff);
  check("Tạo lịch nghỉ hợp lệ", timeOff.status === 201, `HTTP ${timeOff.status}`);
  const overlappingTimeOff = await fetch(`${base}/technicians/me/time-offs`, { method: "POST", headers: auth(techAToken), body: JSON.stringify({ startAt: new Date(startAt.getTime() + 1_000), endAt, reason: "Trùng" }) });
  check("Chặn lịch nghỉ chồng chéo", overlappingTimeOff.status === 409, `HTTP ${overlappingTimeOff.status}`);
  const deleteOther = await fetch(`${base}/technicians/me/time-offs/${createdTimeOff.data.id}`, { method: "DELETE", headers: { authorization: `Bearer ${techBToken}` } });
  check("Technician B không xóa được lịch nghỉ A", deleteOther.status === 404, `HTTP ${deleteOther.status}`);
  const deleteOwn = await fetch(`${base}/technicians/me/time-offs/${createdTimeOff.data.id}`, { method: "DELETE", headers: { authorization: `Bearer ${techAToken}` } });
  check("Technician A xóa lịch nghỉ của mình", deleteOwn.status === 204, `HTTP ${deleteOwn.status}`);
  const concurrentStart = new Date(Date.now() + 172_800_000);
  const concurrentEnd = new Date(concurrentStart.getTime() + 3_600_000);
  const concurrentResponses = await Promise.all([
    fetch(`${base}/technicians/me/time-offs`, { method: "POST", headers: auth(techAToken), body: JSON.stringify({ startAt: concurrentStart, endAt: concurrentEnd }) }),
    fetch(`${base}/technicians/me/time-offs`, { method: "POST", headers: auth(techAToken), body: JSON.stringify({ startAt: concurrentStart, endAt: concurrentEnd }) }),
  ]);
  const concurrentStatuses = concurrentResponses.map((response) => response.status).sort();
  check("Concurrent time-off không tạo lịch trùng", concurrentStatuses.join(",") === "201,409", `HTTP ${concurrentStatuses.join(",")}`);
  const audit = await prisma.securityAuditLog.count({ where: { userId: admin.id, eventType: "ADMIN_ACTION" } });
  check("Duyệt hồ sơ được audit", audit >= 1, `audit=${audit}`);
} finally {
  const profiles = await prisma.technicianProfile.findMany({ where: { userId: { in: userIds } }, select: { id: true } });
  const profileIds = profiles.map((item) => item.id);
  await prisma.technicianTimeOff.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianSchedule.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianSkill.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianProfile.deleteMany({ where: { id: { in: profileIds } } });
  await prisma.securityAuditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
  server.close();
}

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
if (failed.length > 0) process.exitCode = 1;
