process.env.TECHNICIAN_TRAVEL_EARLY_MINUTES = "1440";
process.env.DISABLE_EMAIL = "true";
const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");
const { hashPassword } = await import("../shared/security/password.js");
const { createAccessToken } = await import("../shared/security/token.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const userIds: bigint[] = []; const requestIds: bigint[] = []; const profileIds: bigint[] = [];
function check(name: string, passed: boolean, detail: string) { results.push({ name, passed, detail }); }
async function json(response: Response): Promise<any> { const body = await response.text(); return body ? JSON.parse(body) : null; }

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address(); if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

try {
  const unique = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const passwordHash = await hashPassword("Workflow-Test-2026!");
  const makeUser = async (role: "CUSTOMER" | "TECHNICIAN", label: string) => {
    const user = await prisma.user.create({ data: { email: `workflow-${label}-${unique}@example.test`, fullName: label, passwordHash, role, passwordChangedAt: new Date(), emailVerifiedAt: new Date() } });
    userIds.push(user.id); return user;
  };
  const customer = await makeUser("CUSTOMER", "customer"); const otherCustomer = await makeUser("CUSTOMER", "other-customer");
  const technician = await makeUser("TECHNICIAN", "technician"); const otherTechnician = await makeUser("TECHNICIAN", "other-technician");
  const token = (user: typeof customer, role: "CUSTOMER" | "TECHNICIAN") => createAccessToken({ userId: user.id.toString(), role, tokenVersion: 0 });
  const customerToken = token(customer, "CUSTOMER"); const otherCustomerToken = token(otherCustomer, "CUSTOMER");
  const technicianToken = token(technician, "TECHNICIAN"); const otherTechnicianToken = token(otherTechnician, "TECHNICIAN");
  const auth = (value: string) => ({ "content-type": "application/json", authorization: `Bearer ${value}` });

  const problem = await prisma.problemType.findFirstOrThrow({ where: { name: "Không làm lạnh", deviceType: { name: "Máy lạnh" } }, include: { requiredSkills: true } });
  const skillId = problem.requiredSkills[0]!.skillId;
  const localNow=new Date(Date.now()+7*3600000);
  const start=localNow.getUTCHours()>=21?new Date(Date.UTC(localNow.getUTCFullYear(),localNow.getUTCMonth(),localNow.getUTCDate()+1,1)):new Date(Date.now()+30*60000);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  const time = (hour: number) => new Date(`1970-01-01T${String(hour).padStart(2, "0")}:00:00.000Z`);
  const createProfile = async (userId: bigint, lat: number) => {
    const profile = await prisma.technicianProfile.create({ data: { userId, approvalStatus: "APPROVED", workingStatus: "AVAILABLE", baseLatitude: lat, baseLongitude: 108.21, serviceRadiusKm: 20, averageRating: 4.5, reviewCount: 0, completedJobCount: 0, experienceYears: 3 } });
    profileIds.push(profile.id);
    await prisma.technicianSkill.create({ data: { technicianId: profile.id, skillId, proficiencyLevel: "EXPERT", experienceYears: 3, isVerified: true } });
    await prisma.technicianSchedule.createMany({ data: Array.from({length:7},(_,dayOfWeek)=>({technicianId:profile.id,dayOfWeek,startTime:time(0),endTime:new Date('1970-01-01T23:59:00Z')})) });
    return profile;
  };
  await createProfile(technician.id, 16.055); await createProfile(otherTechnician.id, 16.10);

  const createResponse = await fetch(`${base}/service-requests`, { method: "POST", headers: auth(customerToken), body: JSON.stringify({ deviceTypeId: problem.deviceTypeId.toString(), problemTypeId: problem.id.toString(), title: "Điều hòa không làm lạnh", description: "Điều hòa hoạt động nhưng nhiệt độ phòng không giảm", priority: "NORMAL", preferredStartAt: start.toISOString(), preferredEndAt: end.toISOString(), contactName: "Khách kiểm thử", contactPhone: "0912345678", addressLine: "102 Tô Hữu", ward: "Hòa Cường", district: "Hải Châu", city: "Đà Nẵng", latitude: 16.0544, longitude: 108.2022 }) });
  const created = await json(createResponse); check("Khách tạo yêu cầu", createResponse.status === 201 && created.data.status === "PENDING", `HTTP ${createResponse.status}`);
  const requestId = BigInt(created.data.id); requestIds.push(requestId);

  const matchingResponse = await fetch(`${base}/service-requests/${requestId}/matches`, { method: "POST", headers: auth(customerToken) });
  const matching = await json(matchingResponse); check("Matching trả kỹ thuật viên phù hợp", matchingResponse.status === 201 && matching.data.matches.length >= 1, `HTTP ${matchingResponse.status}; matches=${matching.data?.matches?.length}`);
  const selectedMatch = matching.data.matches.find((item: any) => item.technician.user.id === technician.id.toString()) ?? matching.data.matches.find((item:any)=>item.technician.user.id===otherTechnician.id.toString());
  if(!selectedMatch)throw new Error('No eligible fixture technician; never use a real technician in integration tests');

  const bookingResponse = await fetch(`${base}/service-requests/${requestId}/bookings`, { method: "POST", headers: auth(customerToken), body: JSON.stringify({ technicianMatchId: selectedMatch.id }) });
  const booking = await json(bookingResponse); check("Khách gửi đề nghị đặt lịch", bookingResponse.status === 201 && booking.data.status === "PENDING", `HTTP ${bookingResponse.status}`);
  const selectedTechnicianToken = selectedMatch.technician.user.id === technician.id.toString() ? technicianToken : otherTechnicianToken;
  const wrongTechnicianToken = selectedMatch.technician.user.id === technician.id.toString() ? otherTechnicianToken : technicianToken;

  const wrongAccept = await fetch(`${base}/bookings/${booking.data.id}/respond`, { method: "PATCH", headers: auth(wrongTechnicianToken), body: JSON.stringify({ decision: "ACCEPTED" }) });
  check("KTV khác không thể nhận lịch", wrongAccept.status === 404, `HTTP ${wrongAccept.status}`);
  const accept = await fetch(`${base}/bookings/${booking.data.id}/respond`, { method: "PATCH", headers: auth(selectedTechnicianToken), body: JSON.stringify({ decision: "ACCEPTED" }) });
  check("KTV được chọn chấp nhận lịch", accept.status === 200 && (await json(accept)).data.status === "ACCEPTED", `HTTP ${accept.status}`);

  const skipToRepair = await fetch(`${base}/service-requests/${requestId}/work-status`, { method: "PATCH", headers: auth(selectedTechnicianToken), body: JSON.stringify({ status: "REPAIRING" }) });
  check("Không thể bỏ qua kiểm tra và báo giá", skipToRepair.status === 409, `HTTP ${skipToRepair.status}`);
  for (const [status, label] of [["TRAVELING", "KTV bắt đầu di chuyển"], ["INSPECTING", "KTV bắt đầu kiểm tra"]] as const) {
    const response = await fetch(`${base}/service-requests/${requestId}/work-status`, { method: "PATCH", headers: auth(selectedTechnicianToken), body: JSON.stringify({ status }) });
    check(label, response.status === 200 && (await json(response)).data.status === status, `HTTP ${response.status}`);
  }

  const quoteResponse = await fetch(`${base}/service-requests/${requestId}/quotations`, { method: "POST", headers: auth(selectedTechnicianToken), body: JSON.stringify({ diagnosis: "Tụ điện máy lạnh bị hỏng và không còn đủ điện dung", recommendedSolution: "Thay tụ điện đúng thông số và kiểm tra lại hoạt động", laborCost: 0, additionalCost: 0, items: [{ itemType: "PART", name: "Tụ điện máy lạnh", quantity: 1, unit: "cái", unitPrice: 180000 }] }) });
  const quotation = await json(quoteResponse); check("KTV gửi báo giá", quoteResponse.status === 201 && quotation.data.status === "PENDING", `HTTP ${quoteResponse.status}`);
  check("Backend tính tổng gồm phí kiểm tra đã chốt", Number(quotation.data.totalAmount) === 180000 + Number((await prisma.serviceRequest.findUniqueOrThrow({where:{id:BigInt(requestId)}})).inspectionFee), `total=${quotation.data.totalAmount}`);
  const quoteId = quotation.data.id;
  const otherRead = await fetch(`${base}/service-requests/${requestId}/quotations/latest`, { headers: { authorization: `Bearer ${otherCustomerToken}` } });
  check("Khách khác không đọc được báo giá", otherRead.status === 404, `HTTP ${otherRead.status}`);
  const approve = await fetch(`${base}/quotations/${quoteId}/respond`, { method: "PATCH", headers: auth(customerToken), body: JSON.stringify({ decision: "ACCEPTED" }) });
  check("Khách duyệt báo giá", approve.status === 200 && (await json(approve)).data.status === "ACCEPTED", `HTTP ${approve.status}`);

  const repair = await fetch(`${base}/service-requests/${requestId}/work-status`, { method: "PATCH", headers: auth(selectedTechnicianToken), body: JSON.stringify({ status: "REPAIRING" }) });
  check("KTV bắt đầu sửa chữa sau khi duyệt giá", repair.status === 200 && (await json(repair)).data.status === "REPAIRING", `HTTP ${repair.status}`);
  const doneResponse = await fetch(`${base}/service-requests/${requestId}/completion`, { method: "POST", headers: auth(selectedTechnicianToken), body: JSON.stringify({ workPerformed: "Đã thay tụ điện và kiểm tra thiết bị hoạt động ổn định", completionNote: "Theo dõi thiết bị trong 24 giờ đầu", warrantyDays: 30 }) });
  const done = await json(doneResponse); check("KTV báo hoàn tất và bảo hành", doneResponse.status === 201 && done.data.warrantyDays === 30, `HTTP ${doneResponse.status}`);
  const wrongConfirm = await fetch(`${base}/service-requests/${requestId}/completion/confirm`, { method: "PATCH", headers: auth(otherCustomerToken), body: JSON.stringify({ customerFeedback: "Không phải yêu cầu của tôi" }) });
  check("Khách khác không thể xác nhận hoàn thành", wrongConfirm.status === 404, `HTTP ${wrongConfirm.status}`);
  const confirm = await fetch(`${base}/service-requests/${requestId}/completion/confirm`, { method: "PATCH", headers: auth(customerToken), body: JSON.stringify({ customerFeedback: "Thiết bị hoạt động tốt" }) });
  check("Khách xác nhận hoàn thành", confirm.status === 200 && Boolean((await json(confirm)).data.customerConfirmedAt), `HTTP ${confirm.status}`);
  const collected=await fetch(`${base}/service-requests/${requestId}/completion/payment`,{method:'POST',headers:auth(selectedTechnicianToken),body:JSON.stringify({action:'CASH',confirmed:true,note:'Received full amount in integration fixture'})});
  check('KTV xác nhận thanh toán trước đánh giá',collected.status===200,`HTTP ${collected.status}`);

  const reviewResponse = await fetch(`${base}/service-requests/${requestId}/reviews`, { method: "POST", headers: auth(customerToken), body: JSON.stringify({ rating: 5, punctualityRating: 5, qualityRating: 5, attitudeRating: 5, comment: "Kỹ thuật viên làm việc chuyên nghiệp" }) });
  check("Khách đánh giá kỹ thuật viên", reviewResponse.status === 201 && (await json(reviewResponse)).data.rating === 5, `HTTP ${reviewResponse.status}`);
  const duplicateReview = await fetch(`${base}/service-requests/${requestId}/reviews`, { method: "POST", headers: auth(customerToken), body: JSON.stringify({ rating: 4 }) });
  check("Chặn đánh giá lần hai", duplicateReview.status === 409, `HTTP ${duplicateReview.status}`);
  const finalRequest = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: requestId }, select: { status: true } });
  check("Yêu cầu kết thúc ở COMPLETED", finalRequest.status === "COMPLETED", `status=${finalRequest.status}`);
  const history = await prisma.serviceRequestStatusHistory.findMany({ where: { serviceRequestId: requestId } });
  check("Có lịch sử toàn bộ trạng thái", history.length >= 10, `history=${history.length}`);
} finally {
  await prisma.review.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  await prisma.repairCompletion.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  const quotes = await prisma.quotation.findMany({ where: { serviceRequestId: { in: requestIds } }, select: { id: true } });
  await prisma.quotationItem.deleteMany({ where: { quotationId: { in: quotes.map((item) => item.id) } } });
  await prisma.quotation.deleteMany({ where: { id: { in: quotes.map((item) => item.id) } } });
  await prisma.jobDiagnostic.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  await prisma.booking.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  const runs = await prisma.matchingRun.findMany({ where: { serviceRequestId: { in: requestIds } }, select: { id: true } });
  await prisma.technicianMatch.deleteMany({ where: { matchingRunId: { in: runs.map((item) => item.id) } } });
  await prisma.matchingRun.deleteMany({ where: { id: { in: runs.map((item) => item.id) } } });
  await prisma.serviceRequestStatusHistory.deleteMany({ where: { serviceRequestId: { in: requestIds } } });
  await prisma.serviceRequest.deleteMany({ where: { id: { in: requestIds } } });
  await prisma.technicianSchedule.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianSkill.deleteMany({ where: { technicianId: { in: profileIds } } });
  await prisma.technicianProfile.deleteMany({ where: { id: { in: profileIds } } });
  await prisma.securityAuditLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect(); server.close();
}

const failed = results.filter((item) => !item.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, cleanedUp: true, results }, null, 2));
if (failed.length) process.exitCode = 1;
