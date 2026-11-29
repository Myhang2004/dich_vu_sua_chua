process.env.DISABLE_EMAIL='true';
const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");
const { createAccessToken } = await import("../shared/security/token.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = []; const userIds: bigint[] = []; const requestIds: bigint[] = []; const runIds: bigint[] = []; const profileIds: bigint[] = [];
function check(name: string, passed: boolean, detail: string) { results.push({ name, passed, detail }); }
async function json(response: Response): Promise<any> { const text = await response.text(); return text ? JSON.parse(text) : null; }
const server = app.listen(0, "127.0.0.1"); await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address(); if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

try {
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`; const passwordHash = await hashPassword("Correct-Horse-2026");
  const makeUser = async (role: "CUSTOMER" | "TECHNICIAN", label: string) => prisma.user.create({ data: { email: `booking-${label}-${unique}@example.com`, fullName: label, passwordHash, role, passwordChangedAt: new Date() } });
  const customerA = await makeUser("CUSTOMER", "Customer A"); const customerB = await makeUser("CUSTOMER", "Customer B"); const techA = await makeUser("TECHNICIAN", "Technician A"); const techB = await makeUser("TECHNICIAN", "Technician B");
  userIds.push(customerA.id, customerB.id, techA.id, techB.id);
  const profileA = await prisma.technicianProfile.create({ data: { userId: techA.id, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", baseLatitude: 10.77, baseLongitude: 106.70 } });
  const profileB = await prisma.technicianProfile.create({ data: { userId: techB.id, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", baseLatitude: 10.78, baseLongitude: 106.71 } }); profileIds.push(profileA.id, profileB.id);
  const token = (user: typeof customerA, role: "CUSTOMER" | "TECHNICIAN") => createAccessToken({ userId: user.id.toString(), role, tokenVersion: 0 });
  const customerAToken = token(customerA, "CUSTOMER"); const customerBToken = token(customerB, "CUSTOMER"); const techAToken = token(techA, "TECHNICIAN"); const techBToken = token(techB, "TECHNICIAN");
  const auth = (value: string) => ({ "content-type": "application/json", authorization: `Bearer ${value}` });
  const problem = await prisma.problemType.findFirstOrThrow({ where: { name: "Không làm lạnh", deviceType: { name: "Máy lạnh" } } });
  const config = await prisma.matchingConfig.findFirstOrThrow({ where: { isActive: true } });
  const start = new Date(Date.now() + 7 * 86_400_000); const end = new Date(start.getTime() + 3_600_000);
  const requiredSkills = await prisma.problemRequiredSkill.findMany({ where: { problemTypeId: problem.id, isRequired: true }, select: { skillId: true } });
  await prisma.technicianSkill.createMany({ data: [profileA, profileB].flatMap(profile => requiredSkills.map(item => ({ technicianId: profile.id, skillId: item.skillId, proficiencyLevel: "INTERMEDIATE" as const, experienceYears: 2, isVerified: true }))) });
  const scheduleTime = (hour: number) => new Date(`1970-01-01T${String(hour).padStart(2, "0")}:00:00.000Z`);
  await prisma.technicianSchedule.createMany({ data: [profileA, profileB].flatMap(profile => Array.from({ length: 7 }, (_, dayOfWeek) => ({ technicianId: profile.id, dayOfWeek, startTime: scheduleTime(0), endTime: scheduleTime(23) }))) });
  const createReadyRequest = async (label: string, scheduledStart = start, scheduledEnd = end) => {
    const request = await prisma.serviceRequest.create({ data: { code: `BOOK-${label}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, customerId: customerA.id, deviceTypeId: problem.deviceTypeId, problemTypeId: problem.id, title: "Yêu cầu test booking", description: "Nội dung yêu cầu test booking hợp lệ", status: "AWAITING_BOOKING_CONFIRMATION", preferredStartAt: scheduledStart, preferredEndAt: scheduledEnd, estimatedDurationMinutes: 60, contactName: "Customer A", contactPhone: "0912345678", addressLine: "Địa chỉ test", city: "TP Hồ Chí Minh", latitude: 10.77, longitude: 106.70 } }); requestIds.push(request.id);
    const run = await prisma.matchingRun.create({ data: { serviceRequestId: request.id, matchingConfigId: config.id, status: "COMPLETED", completedAt: new Date(), candidateCount: 2 } }); runIds.push(run.id);
    const matches = await Promise.all([profileA, profileB].map((profile, index) => prisma.technicianMatch.create({ data: { matchingRunId: run.id, serviceRequestId: request.id, technicianId: profile.id, skillScore: 40, distanceScore: 20 - index, availabilityScore: 20, ratingScore: 9, workloadScore: 5, totalScore: 94 - index, distanceKm: 2 + index, earliestAvailableStart: scheduledStart, activeJobCount: 0, rankPosition: index + 1, explanation: { test: true } } })));
    return { request, matchA: matches[0]!, matchB: matches[1]! };
  };

  const first = await createReadyRequest("FIRST");
  const noAuth = await fetch(`${base}/service-requests/${first.request.id}/bookings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ technicianMatchId: first.matchA.id.toString() }) });
  check("Tạo booking bắt buộc đăng nhập", noAuth.status === 401, `HTTP ${noAuth.status}`);
  const wrongOwner = await fetch(`${base}/service-requests/${first.request.id}/bookings`, { method: "POST", headers: auth(customerBToken), body: JSON.stringify({ technicianMatchId: first.matchA.id.toString() }) });
  check("Customer B không đặt lịch cho request A", wrongOwner.status === 404, `HTTP ${wrongOwner.status}`);
  const createResponse = await fetch(`${base}/service-requests/${first.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: first.matchA.id.toString(), scheduledStartAt: "2000-01-01" }) });
  check("Chặn client tự sửa thời gian booking", createResponse.status === 422, `HTTP ${createResponse.status}`);
  const validCreate = await fetch(`${base}/service-requests/${first.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: first.matchA.id.toString() }) });
  const booking = await json(validCreate);
  check("Customer tạo booking từ match hợp lệ", validCreate.status === 201 && booking.data.status === "PENDING", `HTTP ${validCreate.status}`);
  check("Booking dùng thời gian từ service request", booking.data.scheduledStartAt === start.toISOString() && booking.data.scheduledEndAt === end.toISOString(), `${booking.data.scheduledStartAt}`);
  const getOther = await fetch(`${base}/bookings/${booking.data.id}`, { headers: { authorization: `Bearer ${customerBToken}` } });
  check("Customer B không đọc được booking A (IDOR)", getOther.status === 404, `HTTP ${getOther.status}`);
  const techBRespond = await fetch(`${base}/bookings/${booking.data.id}/respond`, { method: "PATCH", headers: auth(techBToken), body: JSON.stringify({ decision: "ACCEPTED" }) });
  check("Technician B không phản hồi booking của A", techBRespond.status === 404, `HTTP ${techBRespond.status}`);

  const responses = await Promise.all([
    fetch(`${base}/bookings/${booking.data.id}/respond`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ decision: "ACCEPTED" }) }),
    fetch(`${base}/bookings/${booking.data.id}/respond`, { method: "PATCH", headers: auth(techAToken), body: JSON.stringify({ decision: "ACCEPTED" }) }),
  ]); const statuses = responses.map((item) => item.status).sort();
  check("Phản hồi đồng thời chỉ chấp nhận một lần", statuses.join(",") === "200,409", `HTTP ${statuses.join(",")}`);
  const assigned = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: first.request.id } });
  check("Accept gán đúng KTV và chuyển ASSIGNED", assigned.status === "ASSIGNED" && assigned.assignedTechnicianUserId === techA.id, `status=${assigned.status}`);

  const conflictRequest = await createReadyRequest("CONFLICT");
  const conflictCreate = await fetch(`${base}/service-requests/${conflictRequest.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: conflictRequest.matchA.id.toString() }) });
  check("Kiểm tra lại và chặn chọn KTV vừa có lịch trùng", conflictCreate.status === 409, `HTTP ${conflictCreate.status}`);
  const alternativeCreate = await fetch(`${base}/service-requests/${conflictRequest.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: conflictRequest.matchB.id.toString() }) });
  const conflictBooking = await json(alternativeCreate);
  const reject = await fetch(`${base}/bookings/${conflictBooking.data.id}/respond`, { method: "PATCH", headers: auth(techBToken), body: JSON.stringify({ decision: "REJECTED", rejectionReason: "Không thể nhận công việc" }) });
  check("KTV từ chối booking có lý do", reject.status === 200 && (await json(reject)).data.status === "REJECTED", `HTTP ${reject.status}`);
  const afterReject = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: conflictRequest.request.id } });
  check("KTV từ chối mở công việc cho KTV khác tự nhận", afterReject.assignmentStatus==='OPEN_FOR_CLAIM' && afterReject.assignedTechnicianUserId === null, `status=${afterReject.assignmentStatus}`);
  const reuseOldMatch = await fetch(`${base}/service-requests/${conflictRequest.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: conflictRequest.matchB.id.toString() }) });
  check("Không cho đặt từ kết quả Matching cũ sau khi KTV từ chối", reuseOldMatch.status === 409, `HTTP ${reuseOldMatch.status}`);

  const expiryRequest = await createReadyRequest("EXPIRY", new Date(start.getTime() + 2 * 86_400_000), new Date(end.getTime() + 2 * 86_400_000));
  const expiredBooking = await prisma.booking.create({ data: { serviceRequestId: expiryRequest.request.id, technicianId: profileB.id, technicianMatchId: expiryRequest.matchB.id, activeRequestKey: expiryRequest.request.id.toString(), scheduledStartAt: expiryRequest.request.preferredStartAt, scheduledEndAt: expiryRequest.request.preferredEndAt, responseDeadlineAt: new Date(Date.now() - 60_000) } });
  await prisma.serviceRequest.update({where:{id:expiryRequest.request.id},data:{assignmentStatus:'WAITING_PREFERRED',autoAssignAt:new Date(expiryRequest.request.preferredStartAt.getTime()-12*3600000)}});
  const readExpired = await fetch(`${base}/bookings/${expiredBooking.id}`, { headers: { authorization: `Bearer ${customerAToken}` } });
  const readExpiredJson = await json(readExpired);
  check("Mở booking quá hạn tự chuyển EXPIRED", readExpired.status === 200 && readExpiredJson.data.status === "EXPIRED", `HTTP ${readExpired.status}; status=${readExpiredJson.data?.status}`);
  const afterExpiry = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: expiryRequest.request.id } });
  check("Booking hết hạn mở công việc cho KTV khác tự nhận", afterExpiry.assignmentStatus==='OPEN_FOR_CLAIM', `status=${afterExpiry.assignmentStatus}`);

  const cancelOther = await fetch(`${base}/bookings/${booking.data.id}/cancel`, { method: "PATCH", headers: auth(customerBToken), body: JSON.stringify({ reason: "Không phải booking của tôi" }) });
  check("Customer B không hủy được booking A", cancelOther.status === 404, `HTTP ${cancelOther.status}`);
  const cancel = await fetch(`${base}/bookings/${booking.data.id}/cancel`, { method: "PATCH", headers: auth(customerAToken), body: JSON.stringify({ reason: "Khách hàng thay đổi kế hoạch" }) });
  check("Booking đã nhận không bị hủy qua đường tắt", cancel.status === 409, `HTTP ${cancel.status}`);
  const cancelRequest=await fetch(`${base}/service-requests/${first.request.id}/cancel`,{method:'PATCH',headers:auth(customerAToken),body:JSON.stringify({reason:'Khách hàng thay đổi kế hoạch'})});
  check('Khách hủy toàn bộ yêu cầu và booking liên quan',cancelRequest.status===200,`HTTP ${cancelRequest.status}`);
  const afterCancel = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: first.request.id } });
  check("Hủy yêu cầu vô hiệu hóa phân công và tăng phiên bản", afterCancel.status === "CANCELLED" && afterCancel.assignmentStatus==='CANCELLED' && afterCancel.scheduleVersion===2 && afterCancel.assignedTechnicianUserId === null, `status=${afterCancel.status}`);

  const raceRequest = await createReadyRequest("RACE", new Date(start.getTime() + 86_400_000), new Date(end.getTime() + 86_400_000));
  const raceCreates = await Promise.all([
    fetch(`${base}/service-requests/${raceRequest.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: raceRequest.matchA.id.toString() }) }),
    fetch(`${base}/service-requests/${raceRequest.request.id}/bookings`, { method: "POST", headers: auth(customerAToken), body: JSON.stringify({ technicianMatchId: raceRequest.matchB.id.toString() }) }),
  ]); const raceStatuses = raceCreates.map((item) => item.status).sort();
  check("Concurrent create chỉ tạo một active booking", raceStatuses.join(",") === "201,409", `HTTP ${raceStatuses.join(",")}`);
  const techList = await json(await fetch(`${base}/bookings?status=PENDING`, { headers: { authorization: `Bearer ${techAToken}` } }));
  check("Technician xem danh sách booking của mình", Array.isArray(techList.data.items), `items=${techList.data.items.length}`);
} finally {
  await prisma.booking.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  await prisma.technicianMatch.deleteMany({ where: { matchingRunId: { in: runIds } } });
  await prisma.matchingRun.deleteMany({ where: { id: { in: runIds } } });
  await prisma.serviceRequestStatusHistory.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  await prisma.serviceRequest.deleteMany({ where: { id: { in: requestIds } } });
  await prisma.technicianSchedule.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianSkill.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianProfile.deleteMany({ where: { id: { in: profileIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect(); server.close();
}
const failed = results.filter((item) => !item.passed); console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2)); if (failed.length) process.exitCode = 1;
