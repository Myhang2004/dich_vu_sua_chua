import { z } from "zod";

const id = z.string().regex(/^\d+$/, "ID không hợp lệ");
const money = z.coerce.number().finite().min(0).max(999_999_999);

export const serviceRequestQuotationParamsSchema = z.object({ id }).strict();
export const quotationParamsSchema = z.object({ id }).strict();
export const createQuotationSchema = z.object({
  baseQuotationId: id.optional(),
  diagnosis: z.string().trim().min(10,'Kết luận kiểm tra cần ít nhất 10 ký tự').max(5000,'Kết luận kiểm tra tối đa 5.000 ký tự'),
  recommendedSolution: z.string().trim().min(10,'Phương án sửa chữa cần ít nhất 10 ký tự').max(5000,'Phương án sửa chữa tối đa 5.000 ký tự'),
  laborCost: money.max(0).default(0),
  additionalCost: money.default(0),
  note: z.string().trim().max(2000).optional(),
  items: z.array(z.object({
    itemType: z.enum(["PART", "SERVICE", "OTHER"]),
    name: z.string().trim().min(2,'Tên linh kiện hoặc dịch vụ cần ít nhất 2 ký tự').max(200,'Tên linh kiện hoặc dịch vụ tối đa 200 ký tự'),
    description: z.string().trim().max(500).optional(),
    quantity: z.coerce.number().positive().max(9999),
    unit: z.string().trim().min(1,'Vui lòng nhập đơn vị tính').max(50,'Đơn vị tính tối đa 50 ký tự'),
    unitPrice: money,
  }).strict()).max(50).default([]),
}).strict();
export const respondQuotationSchema = z.object({
  decision: z.enum(["ACCEPTED", "REJECTED"]),
  rejectionReason: z.string().trim().min(5).max(500).optional(),
}).strict().superRefine((data, context) => {
  if (data.decision === "REJECTED" && !data.rejectionReason) context.addIssue({ code: "custom", path: ["rejectionReason"], message: "Cần cung cấp lý do từ chối" });
  if (data.decision === "ACCEPTED" && data.rejectionReason) context.addIssue({ code: "custom", path: ["rejectionReason"], message: "Không gửi lý do khi chấp nhận" });
});

export type CreateQuotationInput = z.infer<typeof createQuotationSchema>;
export type RespondQuotationInput = z.infer<typeof respondQuotationSchema>;

export const declineRepairSchema = z.object({ reason: z.string().trim().min(5).max(500), confirmed: z.literal(true) }).strict();
export const collectInspectionCashSchema = z.object({ receiptNote: z.string().trim().min(5).max(500), confirmed: z.literal(true) }).strict();
export const retainQuotationSchema = z.object({ explanation: z.string().trim().min(10).max(2000) }).strict();
