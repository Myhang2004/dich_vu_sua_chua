import { prisma } from "../../config/database.js";

const activeStatuses = ["PENDING", "MATCHING", "AWAITING_BOOKING_CONFIRMATION", "ASSIGNED", "TRAVELING", "INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED", "REPAIRING", "AWAITING_CUSTOMER_CONFIRMATION"] as const;

export async function getAdminDashboard() {
  const [customers, technicians, pendingTechnicians, activeRequests, completedRequests, deviceTypes, recentRequests] = await prisma.$transaction([
    prisma.user.count({ where: { role: "CUSTOMER" } }),
    prisma.user.count({ where: { role: "TECHNICIAN" } }),
    prisma.technicianProfile.count({ where: { approvalStatus: "PENDING" } }),
    prisma.serviceRequest.count({ where: { status: { in: [...activeStatuses] } } }),
    prisma.serviceRequest.count({ where: { status: "COMPLETED" } }),
    prisma.deviceType.count({ where: { isActive: true } }),
    prisma.serviceRequest.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, code: true, title: true, status: true, priority: true, createdAt: true, customer: { select: { fullName: true } }, assignedTechnician: { select: { fullName: true } } } }),
  ]);
  return {
    statistics: { customers, technicians, pendingTechnicians, activeRequests, completedRequests, deviceTypes },
    recentRequests: recentRequests.map((request) => ({ id: request.id.toString(), code: request.code, title: request.title, status: request.status, priority: request.priority, createdAt: request.createdAt, customerName: request.customer.fullName, technicianName: request.assignedTechnician?.fullName ?? null })),
  };
}
