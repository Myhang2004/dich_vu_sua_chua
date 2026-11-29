const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");
const { createAccessToken } = await import("../shared/security/token.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const userIds: bigint[] = []; const requestIds: bigint[] = []; const profileIds: bigint[] = [];
let configId: bigint | undefined; let previousConfigId: bigint | undefined;
function check(name: string, passed: boolean, detail: string) { results.push({ name, passed, detail }); }
async function json(response: Response): Promise<any> { const text = await response.text(); return text ? JSON.parse(text) : null; }

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address(); if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

try {
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const passwordHash = await hashPassword("Correct-Horse-2026");
  const makeUser = async (role: "CUSTOMER" | "TECHNICIAN" | "ADMIN", label: string) => prisma.user.create({ data: { email: `matching-${label}-${unique}@example.com`, fullName: label, passwordHash, role, passwordChangedAt: new Date() } });
  const customerA = await makeUser("CUSTOMER", "Khách A"); const customerB = await makeUser("CUSTOMER", "Khách B");
  const admin = await makeUser("ADMIN", "Admin Matching"); const minh = await makeUser("TECHNICIAN", "Anh Minh"); const far = await makeUser("TECHNICIAN", "Anh Kỹ Thuật Xa"); const timeOffUser = await makeUser("TECHNICIAN", "KTV Đang Nghỉ");
  userIds.push(customerA.id, customerB.id, admin.id, minh.id, far.id, timeOffUser.id);
  const access = (user: typeof customerA, role: "CUSTOMER" | "TECHNICIAN" | "ADMIN") => createAccessToken({ userId: user.id.toString(), role, tokenVersion: 0 });
  const customerAToken = access(customerA, "CUSTOMER"); const customerBToken = access(customerB, "CUSTOMER"); const adminToken = access(admin, "ADMIN");
  const auth = (token: string) => ({ "content-type": "application/json", authorization: `Bearer ${token}` });

  const problem = await prisma.problemType.findFirstOrThrow({ where: { name: "Không làm lạnh", deviceType: { name: "Máy lạnh" } }, include: { requiredSkills: true } });
  const skillId = problem.requiredSkills[0]!.skillId;
  const requestStart = new Date(Date.now() + 7 * 86_400_000); requestStart.setUTCHours(8, 30, 0, 0); // 15:30 Việt Nam
  const requestEnd = new Date(requestStart.getTime() + 60 * 60_000);
  const time = (hour: number) => new Date(`1970-01-01T${String(hour).padStart(2, "0")}:00:00.000Z`);
  const makeProfile = async (userId: bigint, latitude: number, longitude: number, rating: number, reviews: number) => {
    const profile = await prisma.technicianProfile.create({ data: { userId, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", baseLatitude: latitude, baseLongitude: longitude, serviceRadiusKm: 15, averageRating: rating, reviewCount: reviews, maxConcurrentJobs: 3, approvedByUserId: admin.id, approvedAt: new Date() } });
    profileIds.push(profile.id);
    await prisma.technicianSkill.create({ data: { technicianId: profile.id, skillId, proficiencyLevel: "EXPERT", experienceYears: 5, isVerified: true } });
    await prisma.technicianSchedule.create({ data: { technicianId: profile.id, dayOfWeek: requestStart.getUTCDay(), startTime: time(8), endTime: time(18) } });
    return profile;
  };
  const minhProfile = await makeProfile(minh.id, 10.7769, 106.7174, 4.8, 312);
  const farProfile = await makeProfile(far.id, 10.7769, 106.7900, 5, 100);
  const timeOffProfile = await makeProfile(timeOffUser.id, 10.7769, 106.7050, 5, 100);
  await prisma.technicianTimeOff.create({ data: { technicianId: timeOffProfile.id, startAt: requestStart, endAt: requestEnd, reason: "Đang nghỉ" } });

  const createRequest = async (code: string, start: Date, end: Date) => {
    const item = await prisma.serviceRequest.create({ data: { code, customerId: customerA.id, deviceTypeId: problem.deviceTypeId, problemTypeId: problem.id, title: "Máy lạnh không lạnh", description: "Máy lạnh hoạt động nhưng không tạo khí lạnh", preferredStartAt: start, preferredEndAt: end, estimatedDurationMinutes: 60, contactName: "Khách A", contactPhone: "0912345678", addressLine: "Địa chỉ test", city: "TP Hồ Chí Minh", latitude: 10.7769, longitude: 106.7009 } });
    requestIds.push(item.id); return item;
  };
  const request = await createRequest(`MATCH-${Date.now()}`, requestStart, requestEnd);
  const workloadRequest = await createRequest(`LOAD-${Date.now()}`, new Date(requestEnd.getTime() + 86_400_000), new Date(requestEnd.getTime() + 90_000_000));
  await prisma.booking.create({ data: { serviceRequestId: workloadRequest.id, technicianId: farProfile.id, status: "PENDING", scheduledStartAt: workloadRequest.preferredStartAt, scheduledEndAt: workloadRequest.preferredEndAt, responseDeadlineAt: new Date(Date.now() + 3_600_000) } });

  const oldConfig = await prisma.matchingConfig.findFirst({ where: { activeKey: true } }); previousConfigId = oldConfig?.id;
  const version = Math.floor(Date.now() / 1000);
  const badConfig = await fetch(`${base}/admin/matching-configs`, { method: "POST", headers: auth(adminToken), body: JSON.stringify({ version, skillWeight: 0.4, distanceWeight: 0.4, availabilityWeight: 0.2, ratingWeight: 0.1, workloadWeight: 0.1 }) });
  check("Cấu hình sai tổng trọng số bị chặn", badConfig.status === 422, `HTTP ${badConfig.status}`);
  const configResponse = await fetch(`${base}/admin/matching-configs`, { method: "POST", headers: auth(adminToken), body: JSON.stringify({ version, skillWeight: 0.4, distanceWeight: 0.25, availabilityWeight: 0.2, ratingWeight: 0.1, workloadWeight: 0.05, maxDistanceKm: 15, minimumReviewCount: 10, defaultGlobalRating: 4.5, resultLimit: 5 }) });
  const config = await json(configResponse); configId = BigInt(config.data.id);
  check("Admin kích hoạt cấu hình 40/25/20/10/5", configResponse.status === 201, `HTTP ${configResponse.status}`);
  const customerConfig = await fetch(`${base}/admin/matching-configs/active`, { headers: { authorization: `Bearer ${customerAToken}` } });
  check("Customer không truy cập cấu hình Admin", customerConfig.status === 403, `HTTP ${customerConfig.status}`);

  const runResponse = await fetch(`${base}/service-requests/${request.id}/matches`, { method: "POST", headers: auth(customerAToken) });
  const matched = await json(runResponse);
  check("Customer chạy matching cho request của mình", runResponse.status === 201, `HTTP ${runResponse.status}`);
  check("Matching trả hai ứng viên đủ điều kiện", matched.data.matches.length === 2, `matches=${matched.data.matches.length}`);
  check("Kỹ thuật viên đang nghỉ bị loại", !matched.data.matches.some((item: any) => item.technician.user.fullName === "KTV Đang Nghỉ"), "không có trong kết quả");
  const first = matched.data.matches[0];
  check("Kỹ thuật viên gần hơn được xếp hạng 1", first.technician.user.fullName === "Anh Minh" && first.rankPosition === 1, `rank1=${first.technician.user.fullName}`);
  const parts = [first.skillScore, first.distanceScore, first.availabilityScore, first.ratingScore, first.workloadScore].map(Number);
  check("Chi tiết điểm cộng đúng bằng tổng điểm", Math.abs(parts.reduce((sum, item) => sum + item, 0) - Number(first.totalScore)) < 0.06, `parts=${parts.join("+")}; total=${first.totalScore}`);
  check("Giải thích lưu trọng số và kỹ năng", first.explanation.weights.skill === 0.4 && first.explanation.matchedSkillCount >= 1, JSON.stringify(first.explanation));
  const farMatch = matched.data.matches.find((item: any) => item.technician.user.fullName === "Anh Kỹ Thuật Xa");
  check("Khối lượng công việc làm giảm điểm", Number(farMatch.workloadScore) < 5 && farMatch.activeJobCount === 1, `workload=${farMatch.workloadScore}; jobs=${farMatch.activeJobCount}`);
  const requestAfter = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: request.id }, select: { status: true } });
  check("Request chuyển sang chờ xác nhận đặt lịch", requestAfter.status === "AWAITING_BOOKING_CONFIRMATION", `status=${requestAfter.status}`);

  const otherCustomer = await fetch(`${base}/service-requests/${request.id}/matches`, { headers: { authorization: `Bearer ${customerBToken}` } });
  check("Customer B không xem được kết quả A (IDOR)", otherCustomer.status === 404, `HTTP ${otherCustomer.status}`);
  const repeat = await fetch(`${base}/service-requests/${request.id}/matches`, { method: "POST", headers: auth(customerAToken) });
  check("Không chạy lại matching ở trạng thái không hợp lệ", repeat.status === 409, `HTTP ${repeat.status}`);

  const concurrentRequest = await createRequest(`RACE-${Date.now()}`, new Date(requestStart.getTime() + 86_400_000), new Date(requestEnd.getTime() + 86_400_000));
  await prisma.technicianSchedule.createMany({ data: [
    { technicianId: minhProfile.id, dayOfWeek: concurrentRequest.preferredStartAt.getUTCDay(), startTime: time(8), endTime: time(18) },
    { technicianId: farProfile.id, dayOfWeek: concurrentRequest.preferredStartAt.getUTCDay(), startTime: time(8), endTime: time(18) },
  ] });
  const concurrent = await Promise.all([
    fetch(`${base}/service-requests/${concurrentRequest.id}/matches`, { method: "POST", headers: auth(customerAToken) }),
    fetch(`${base}/service-requests/${concurrentRequest.id}/matches`, { method: "POST", headers: auth(customerAToken) }),
  ]);
  const statuses = concurrent.map((response) => response.status).sort();
  check("Concurrent matching không tạo hai run thành công", statuses.filter((status) => status === 201).length === 1 && statuses.every((status) => status === 201 || status === 409), `HTTP ${statuses.join(",")}`);
} finally {
  await prisma.booking.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  const runs = await prisma.matchingRun.findMany({ where: { serviceRequestId: { in: requestIds } }, select: { id: true } });
  await prisma.technicianMatch.deleteMany({ where: { matchingRunId: { in: runs.map((item) => item.id) } } });
  await prisma.matchingRun.deleteMany({ where: { id: { in: runs.map((item) => item.id) } } });
  await prisma.serviceRequestStatusHistory.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  await prisma.serviceRequest.deleteMany({ where: { id: { in: requestIds } } });
  await prisma.technicianSchedule.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianTimeOff.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianSkill.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianProfile.deleteMany({ where: { id: { in: profileIds } } });
  if (configId) await prisma.matchingConfig.deleteMany({ where: { id: configId } });
  if (previousConfigId) await prisma.matchingConfig.update({ where: { id: previousConfigId }, data: { isActive: true, activeKey: true } });
  await prisma.securityAuditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect(); server.close();
}

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
if (failed.length) process.exitCode = 1;
