import assert from "node:assert/strict";
import { app } from "../app.js";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { createAccessToken } from "../shared/security/token.js";

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
const userIds: bigint[] = [], requestIds: bigint[] = [];
let deviceId: bigint | undefined, problemId: bigint | undefined;
const server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server.once("listening", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Test server unavailable");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;
let passed = 0;
function check(name: string, condition: unknown) { assert.ok(condition, name); passed++; console.log(`PASS ${name}`); }
async function user(role: "CUSTOMER" | "TECHNICIAN" | "ADMIN", label: string) {
  const result = await prisma.user.create({ data: { fullName: `Test ${label}`, email: `inspection-${label}-${suffix}@example.com`, passwordHash: "test-only-no-login", role, emailVerifiedAt: new Date() } });
  userIds.push(result.id);
  return { id: result.id, token: createAccessToken({ userId: result.id.toString(), role, tokenVersion: 0 }) };
}
async function api(path: string, token: string, body?: unknown, method = body ? "POST" : "GET") {
  const response = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...(await response.json() as any) };
}
try {
  const customer = await user("CUSTOMER", "customer"), stranger = await user("CUSTOMER", "stranger");
  const tech = await user("TECHNICIAN", "technician"), otherTech = await user("TECHNICIAN", "other-tech"), admin = await user("ADMIN", "admin");
  const profile = await prisma.technicianProfile.create({ data: { userId: tech.id, baseLatitude: 16.06, baseLongitude: 108.2, approvalStatus: "APPROVED", workingStatus: "AVAILABLE" } });
  const device = await prisma.deviceType.create({ data: { name: `Inspection test ${suffix}`, inspectionFee: 70000 } }); deviceId = device.id;
  const problem = await prisma.problemType.create({ data: { deviceTypeId: device.id, name: "Test problem", estimatedDurationMinutes: 60 } }); problemId = problem.id;
  async function fixture(fee: number) {
    const req = await prisma.serviceRequest.create({ data: {
      code: `IP-${Date.now()}-${requestIds.length}`, customerId: customer.id, assignedTechnicianUserId: tech.id,
      deviceTypeId: device.id, problemTypeId: problem.id, title: "Inspection payment test", description: "Integration test",
      status: "INSPECTING", inspectionFee: fee, preferredStartAt: new Date(), preferredEndAt: new Date(Date.now() + 3600000),
      estimatedDurationMinutes: 60, contactName: "Test customer", contactPhone: "0912345678", addressLine: "Test address", city: "Đà Nẵng", latitude: 16.06, longitude: 108.2,
    } }); requestIds.push(req.id);
    const booking = await prisma.booking.create({ data: { serviceRequestId: req.id, technicianId: profile.id, status: "ACCEPTED", scheduledStartAt: req.preferredStartAt, scheduledEndAt: req.preferredEndAt, responseDeadlineAt: new Date() } });
    const quote = await api(`/service-requests/${req.id}/quotations`, tech.token, { diagnosis: "Inspection diagnosis", recommendedSolution: "Replace faulty component", items: [{ itemType: "PART", name: "Component", quantity: 1, unit: "piece", unitPrice: 250000 }] });
    assert.equal(quote.status, 201, JSON.stringify(quote));
    return { id: req.id, bookingId: booking.id, quoteId: quote.data.id };
  }
  const req = await fixture(70000);
  const declinePath = `/service-requests/${req.id}/quotations/decline-repair`, cashPath = `/service-requests/${req.id}/quotations/inspection-payment/cash`;
  const reason = { confirmed: true, reason: "Customer does not want to repair" }, receipt = { confirmed: true, receiptNote: "Received full cash payment from customer" };
  check("other customer cannot decline", (await api(declinePath, stranger.token, reason)).status === 404);
  check("technician cannot decline on behalf of customer", (await api(declinePath, tech.token, reason)).status === 403);
  check("confirmation required", (await api(declinePath, customer.token, { reason: reason.reason })).status === 422);
  check("cannot collect before customer declines", (await api(cashPath, tech.token, receipt)).status === 409);
  const adjust = await api(`/quotations/${req.quoteId}/respond`, customer.token, { decision: "REJECTED", rejectionReason: "Please review component cost" }, "PATCH");
  check("adjustment returns to inspection", adjust.status === 200 && (await prisma.serviceRequest.findUniqueOrThrow({ where: { id: req.id } })).status === "INSPECTING");
  const revised = await api(`/service-requests/${req.id}/quotations`, tech.token, { diagnosis: "Updated diagnosis details", recommendedSolution: "Replace faulty component", items: [{ itemType: "PART", name: "Component", quantity: 1, unit: "piece", unitPrice: 250000 }] });
  check("revision increments version and includes fee once", revised.status === 201 && revised.data.version === 2 && Number(revised.data.totalAmount) === 320000);
  // Device prices changing must not affect the request's agreed fee.
  await prisma.deviceType.update({ where: { id: device.id }, data: { inspectionFee: 90000 } });
  check("decline succeeds", (await api(declinePath, customer.token, reason)).status === 200);
  let saved = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: req.id } });
  check("only agreed inspection fee is due", saved.status === "REPAIR_DECLINED" && saved.inspectionPaymentStatus === "UNPAID" && Number(saved.inspectionAmountDue) === 70000);
  check("declined repair releases active booking key", (await prisma.booking.findUniqueOrThrow({ where: { id: req.bookingId } })).activeRequestKey === null);
  check("declined repair does not block technician availability", await prisma.booking.count({ where: { id: req.bookingId, status: { in: ["PENDING", "ACCEPTED"] }, serviceRequest: { status: { notIn: ["REPAIR_DECLINED", "CLOSED"] } } } }) === 0);
  check("customer booking exposes settlement", (await api(`/bookings/${req.bookingId}`, customer.token)).data.serviceRequest.inspectionAmountDue === "70000");
  check("duplicate decline is harmless", (await api(declinePath, customer.token, reason)).status === 200);
  check("only one decline audit event", await prisma.serviceRequestStatusHistory.count({ where: { serviceRequestId: req.id, action: "CUSTOMER_DECLINED_REPAIR" } }) === 1);
  check("customer cannot confirm cash", (await api(cashPath, customer.token, receipt)).status === 403);
  check("other technician cannot confirm cash", (await api(cashPath, otherTech.token, receipt)).status === 404);
  check("new quote blocked after decline", (await api(`/service-requests/${req.id}/quotations`, tech.token, { diagnosis: "Inspection diagnosis", recommendedSolution: "Replace faulty component" })).status === 409);
  check("repair blocked after decline", (await api(`/service-requests/${req.id}/work-status`, tech.token, { status: "REPAIRING" }, "PATCH")).status === 409);
  check("old quote cannot be accepted", (await api(`/quotations/${revised.data.id}/respond`, customer.token, { decision: "ACCEPTED" }, "PATCH")).status === 409);
  const collections = await Promise.all([api(cashPath, tech.token, receipt), api(cashPath, tech.token, receipt)]);
  check("concurrent cash confirmation is harmless", collections.every(item => item.status === 200));
  saved = await prisma.serviceRequest.findUniqueOrThrow({ where: { id: req.id } });
  check("cash closes request and saves receipt", saved.status === "CLOSED" && saved.inspectionPaymentStatus === "PAID" && saved.inspectionCollectedBy === tech.id && Boolean(saved.inspectionPaidAt && saved.closedAt) && saved.inspectionReceiptNote === receipt.receiptNote);
  check("cash collection has one audit event", await prisma.serviceRequestStatusHistory.count({ where: { serviceRequestId: req.id, action: "INSPECTION_CASH_COLLECTED" } }) === 1);
  check("admin sees settled request", (await api(`/admin/requests/${req.id}`, admin.token)).data.inspectionPaymentStatus === "PAID");
  const free = await fixture(0);
  check("zero fee closes immediately", (await api(`/service-requests/${free.id}/quotations/decline-repair`, customer.token, reason)).data.status === "CLOSED");
  check("zero fee requires no payment", (await prisma.serviceRequest.findUniqueOrThrow({ where: { id: free.id } })).inspectionPaymentStatus === "NOT_REQUIRED");
  check("no cash collection on free request", (await api(`/service-requests/${free.id}/quotations/inspection-payment/cash`, tech.token, receipt)).status === 409);
  const approved = await fixture(70000);
  check("normal approval still works", (await api(`/quotations/${approved.quoteId}/respond`, customer.token, { decision: "ACCEPTED" }, "PATCH")).status === 200);
  check("cannot decline an already approved repair", (await api(`/service-requests/${approved.id}/quotations/decline-repair`, customer.token, reason)).status === 409);
  const negotiation = await fixture(70000);
  const negotiationPath = `/service-requests/${negotiation.id}/quotations`;
  await api(`/quotations/${negotiation.quoteId}/respond`, customer.token, { decision: "REJECTED", rejectionReason: "Component price is too high" }, "PATCH");
  const original = await api(negotiationPath + '/latest', tech.token);
  const { quotationEditorValues } = await import(new URL('../../../frontend/src/features/quotation/quotation-editor.ts', import.meta.url).href);
  const editor = quotationEditorValues(original.data);
  check("revision form copies diagnosis, note, charges and source quote", editor.baseQuotationId === negotiation.quoteId && editor.diagnosis === original.data.diagnostic.diagnosis && editor.additionalCost === Number(original.data.additionalCost));
  check("revision form excludes auto inspection line", editor.items.length === 1 && editor.items[0].name === "Component" && editor.items[0].unitPrice === 250000);
  const legacyEditor = quotationEditorValues({...original.data,laborCost:'150000'});
  check("legacy labor is preserved as editable service", legacyEditor.items.length === 2 && legacyEditor.items[1].itemType === 'SERVICE' && legacyEditor.items[1].unitPrice === 150000);
  editor.items[0].unitPrice = 200000;
  editor.diagnosis = "Updated inspection diagnosis";
  editor.recommendedSolution = "Use an alternative component";
  const newVersion = await api(negotiationPath, tech.token, editor);
  check("editing old quote creates next version of same request", newVersion.status === 201 && newVersion.data.version === 2 && newVersion.data.serviceRequestId === negotiation.id.toString());
  check("revision totals include inspection exactly once", Number(newVersion.data.totalAmount) === 270000 && newVersion.data.items.filter((item:any)=>item.isInspectionFee).length === 1);
  let history = await api(negotiationPath + '/history', customer.token);
  check("history preserves both monetary versions", history.data.quotations.length === 2 && Number(history.data.quotations[1].totalAmount) === 320000);
  check("history preserves diagnosis of prior version", history.data.quotations[1].diagnostic.diagnosis === original.data.diagnostic.diagnosis && history.data.quotations[0].diagnostic.diagnosis === editor.diagnosis);
  check("other customer cannot see quotation history", (await api(negotiationPath + '/history', stranger.token)).status === 404);
  check("other technician cannot see quotation history", (await api(negotiationPath + '/history', otherTech.token)).status === 404);
  check("admin can see quotation history", (await api(negotiationPath + '/history', admin.token)).status === 200);
  await api(`/quotations/${newVersion.data.id}/respond`, customer.token, { decision: "REJECTED", rejectionReason: "Please reduce the price further" }, "PATCH");
  check("stale edit cannot revise an earlier version", (await api(negotiationPath, tech.token, editor)).status === 409);
  const retainPath = `/quotations/${newVersion.data.id}/retain-price`;
  const explanation = {explanation:"Component pricing is already at the supplier minimum."};
  check("keep-price requires explanation", (await api(retainPath, tech.token, {explanation:""})).status === 422);
  check("customer cannot retain price as technician", (await api(retainPath, customer.token, explanation)).status === 403);
  check("other technician cannot retain price", (await api(retainPath, otherTech.token, explanation)).status === 404);
  check("cannot reopen old quote by retaining its price", (await api(`/quotations/${negotiation.quoteId}/retain-price`, tech.token, explanation)).status === 409);
  const retained = await api(retainPath, tech.token, explanation);
  check("retaining price reopens same version and total", retained.status === 200 && retained.data.id === newVersion.data.id && retained.data.version === 2 && Number(retained.data.totalAmount) === 270000 && retained.data.status === "PENDING");
  check("customer sees technician explanation", (await api(negotiationPath + '/latest', customer.token)).data.technicianResponse === explanation.explanation);
  check("retaining price returns request to customer confirmation", (await prisma.serviceRequest.findUniqueOrThrow({where:{id:negotiation.id}})).status === 'AWAITING_QUOTE_APPROVAL');
  check("cannot retain price again while awaiting customer", (await api(retainPath, tech.token, explanation)).status === 409);
  history = await api(negotiationPath + '/history', tech.token);
  check("retain action is audited without creating another version", history.data.quotations.length === 2 && history.data.events.some((event:any)=>event.action === 'QUOTATION_PRICE_RETAINED' && event.note === explanation.explanation));
  check("customer can accept retained quote", (await api(`/quotations/${newVersion.data.id}/respond`, customer.token, {decision:'ACCEPTED'},'PATCH')).status === 200);
  const declineRetained = await fixture(70000);
  await api(`/quotations/${declineRetained.quoteId}/respond`, customer.token, {decision:'REJECTED',rejectionReason:'Price is higher than expected'},'PATCH');
  await api(`/quotations/${declineRetained.quoteId}/retain-price`, tech.token, explanation);
  check("customer can stop repair after price retained", (await api(`/service-requests/${declineRetained.id}/quotations/decline-repair`,customer.token,reason)).data.status==='REPAIR_DECLINED');
  const demoPath=`/service-requests/${declineRetained.id}/quotations/transfer-demo`;
  const realBefore=await prisma.serviceRequest.findUniqueOrThrow({where:{id:declineRetained.id},select:{status:true,inspectionPaymentStatus:true,inspectionPaidAt:true}});
  check("admin initially sees empty shared simulation",(await api(demoPath,admin.token)).data.status==='READY');
  check("cannot approve simulation before customer reports",(await api(demoPath,admin.token,{action:'CONFIRM',note:'Matched demo only',transaction:'DEMO-TX-001'})).status===409);
  check("customer reports shared transfer simulation",(await api(demoPath,customer.token,{action:'REPORT',note:'Shared demo from customer'})).data.status==='PENDING');
  const adminDemo=await api(demoPath,admin.token);
  check("admin sees customer's pending simulation and note",adminDemo.data.status==='PENDING'&&adminDemo.data.customerNote==='Shared demo from customer');
  check("other customer cannot read simulation",(await api(demoPath,stranger.token)).status===404);
  check("technician cannot read admin transfer simulation",(await api(demoPath,tech.token)).status===403);
  check("customer cannot approve simulation",(await api(demoPath,customer.token,{action:'CONFIRM',note:'Customer cannot approve',transaction:'DEMO-TX-001'})).status===403);
  check("admin cannot report transfer as customer",(await api(demoPath,admin.token,{action:'REPORT',note:'Admin cannot report'})).status===403);
  await api(demoPath,customer.token,{action:'REPORT',note:'Duplicate report'});
  check("duplicate simulation report does not duplicate history",(await api(demoPath,admin.token)).data.events.length===1);
  check("admin can reject simulation",(await api(demoPath,admin.token,{action:'REJECT',note:'Demo transfer not found'})).data.status==='REJECTED');
  check("customer sees admin rejection from another session",(await api(demoPath,customer.token)).data.reviewNote==='Demo transfer not found');
  await api(demoPath,customer.token,{action:'REPORT',note:'Retry demo transfer'});
  check("admin can confirm shared simulation",(await api(demoPath,admin.token,{action:'CONFIRM',note:'Matched demo only',transaction:'DEMO-TX-001'})).data.status==='CONFIRMED');
  check("customer reload retains admin confirmation",(await api(demoPath,customer.token)).data.status==='CONFIRMED');
  const adminPaymentSummary=await api(`/admin/requests/${declineRetained.id}`,admin.token);
  check("admin detail exposes receipt and confirmed demo for payment summary",adminPaymentSummary.data.transferDemo?.state.status==='CONFIRMED'&&adminPaymentSummary.data.transferDemo.state.transaction==='DEMO-TX-001'&&adminPaymentSummary.data.inspectionPaymentStatus==='UNPAID');
  const adminListPath='/admin/requests?page=1&pageSize=10&search='+encodeURIComponent(adminPaymentSummary.data.code);
  const adminList=await api(adminListPath,admin.token);
  check("admin request list exposes same confirmed demo as detail",adminList.data.items[0]?.transferDemoStatus==='CONFIRMED'&&adminList.data.items[0]?.status==='REPAIR_DECLINED');
  const adminOverview=await api('/admin/dashboard',admin.token);
  check("admin overview exposes confirmed demo consistently",adminOverview.data.recentRequests.find((item:any)=>item.id===declineRetained.id.toString())?.transferDemoStatus==='CONFIRMED');
  const dashboardRequests=await api('/service-requests?page=1&pageSize=50',customer.token);
  const dashboardRequest=dashboardRequests.data.items.find((item:any)=>item.id===declineRetained.id.toString());
  check("dashboard request exposes confirmed simulation separately",dashboardRequest?.transferDemoStatus==='CONFIRMED'&&dashboardRequest.status==='REPAIR_DECLINED');
  const {inspectionDemoMeta}=await import(new URL('../../../frontend/src/features/quotation/inspection-transfer-demo.ts',import.meta.url).href);
  check("dashboard shows confirmed demo label",inspectionDemoMeta(dashboardRequest)?.label==='Đã xác nhận phí kiểm tra · Mô phỏng');
  check("admin list and customer dashboard use identical demo label",inspectionDemoMeta(adminList.data.items[0])?.label===inspectionDemoMeta(dashboardRequest)?.label);
  check("real closed request keeps its real label",inspectionDemoMeta({...dashboardRequest,status:'CLOSED'})===undefined);
  const realAfter=await prisma.serviceRequest.findUniqueOrThrow({where:{id:declineRetained.id},select:{status:true,inspectionPaymentStatus:true,inspectionPaidAt:true}});
  check("simulation never changes real payment or request status",JSON.stringify(realBefore)===JSON.stringify(realAfter));
  check("another request has separate simulation",(await api(`/service-requests/${req.id}/quotations/transfer-demo`,admin.token)).data.status==='READY');
  check("customer cannot reset simulation",(await api(demoPath,customer.token,{action:'RESET'})).status===403);
  check("admin can reset simulation for another test",(await api(demoPath,admin.token,{action:'RESET'})).data.events.length===0);
  const resetDashboard=await api(`/service-requests/${declineRetained.id}`,customer.token);
  check("reset simulation restores actual waiting label",resetDashboard.data.transferDemoStatus==='READY'&&inspectionDemoMeta(resetDashboard.data)===undefined);
  const adminListReset=await api(adminListPath,admin.token);
  check("admin list resets to real status after simulation reset",adminListReset.data.items[0]?.transferDemoStatus==='READY'&&inspectionDemoMeta(adminListReset.data.items[0])===undefined);
  console.log(`All ${passed} inspection-payment integration checks passed.`);
} finally {
  if (requestIds.length) {
    const where = { serviceRequestId: { in: requestIds } };
    await prisma.serviceRequestStatusHistory.deleteMany({ where });
    await prisma.quotationItem.deleteMany({ where: { quotation: where } });
    await prisma.quotation.deleteMany({ where });
    await prisma.jobDiagnostic.deleteMany({ where });
    await prisma.booking.deleteMany({ where });
    await prisma.serviceRequest.deleteMany({ where: { id: { in: requestIds } } });
  }
  if (problemId) await prisma.problemType.delete({ where: { id: problemId } });
  if (deviceId) await prisma.deviceType.delete({ where: { id: deviceId } });
  if (userIds.length) {
    await prisma.technicianProfile.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.securityAuditLog.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  await prisma.$disconnect();
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
