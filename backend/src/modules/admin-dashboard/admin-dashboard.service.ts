import { prisma } from "../../config/database.js";
import { transferDemoStatus } from "../quotation/inspection-transfer-demo.service.js";

const activeStatuses = ["PENDING", "MATCHING", "AWAITING_BOOKING_CONFIRMATION", "ASSIGNED", "TRAVELING", "INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED", "REPAIRING", "AWAITING_CUSTOMER_CONFIRMATION", "REPAIR_DECLINED"] as const;

export async function getAdminDashboard() {
  const [customers, technicians, pendingTechnicians, activeRequests, completedRequests, deviceTypes, recentRequests] = await prisma.$transaction([
    prisma.user.count({ where: { role: "CUSTOMER" } }),
    prisma.user.count({ where: { role: "TECHNICIAN" } }),
    prisma.technicianProfile.count({ where: { approvalStatus: "PENDING" } }),
    prisma.serviceRequest.count({ where: { isTestRequest:false,status: { in: [...activeStatuses] } } }),
    prisma.serviceRequest.count({ where: { isTestRequest:false,status: "COMPLETED" } }),
    prisma.deviceType.count({ where: { isActive: true } }),
    prisma.serviceRequest.findMany({where:{isTestRequest:false}, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, code: true, title: true, status: true,serviceStatus:true,assignmentStatus:true,assignmentSource:true, priority: true, createdAt: true, bankTransfer:{select:{status:true}},transferDemo: {select:{state:true}}, customer: { select: { fullName: true } }, assignedTechnician: { select: { fullName: true } } } }),
  ]);
  return {
    statistics: { customers, technicians, pendingTechnicians, activeRequests, completedRequests, deviceTypes },
    recentRequests: recentRequests.map((request) => ({ id: request.id.toString(), code: request.code, title: request.title, status: request.status,serviceStatus:request.serviceStatus,assignmentStatus:request.assignmentStatus,assignmentSource:request.assignmentSource, transferDemoStatus:request.bankTransfer?null:transferDemoStatus(request.transferDemo?.state), priority: request.priority, createdAt: request.createdAt, customerName: request.customer.fullName, technicianName: request.assignedTechnician?.fullName ?? null })),
  };
}
