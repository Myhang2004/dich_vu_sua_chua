import { z } from "zod";

const id = z.string().regex(/^\d+$/, "ID không hợp lệ");
export const serviceRequestBookingParamsSchema = z.object({ id }).strict();
export const bookingParamsSchema = z.object({ id }).strict();
export const createBookingSchema = z.object({ technicianMatchId: id }).strict();
export const respondBookingSchema = z.object({
  decision: z.enum(["ACCEPTED", "REJECTED"]),
  rejectionReason: z.string().trim().min(5).max(500).optional(),
}).strict().superRefine((data, context) => {
  if (data.decision === "REJECTED" && !data.rejectionReason) context.addIssue({ code: "custom", path: ["rejectionReason"], message: "Cần cung cấp lý do từ chối" });
  if (data.decision === "ACCEPTED" && data.rejectionReason) context.addIssue({ code: "custom", path: ["rejectionReason"], message: "Không gửi lý do khi chấp nhận" });
});
export const cancelBookingSchema = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
export const listBookingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(["PENDING", "ACCEPTED", "REJECTED", "EXPIRED", "CANCELLED"]).optional(),
}).strict();
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
