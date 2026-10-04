import { z } from "zod";

const id = z.string().regex(/^\d+$/, "ID không hợp lệ");
const money = z.coerce.number().finite().min(0).max(999_999_999);

export const serviceRequestQuotationParamsSchema = z.object({ id }).strict();
export const quotationParamsSchema = z.object({ id }).strict();
export const createQuotationSchema = z.object({
  diagnosis: z.string().trim().min(10).max(5000),
  recommendedSolution: z.string().trim().min(10).max(5000),
  laborCost: money,
  additionalCost: money.default(0),
  note: z.string().trim().max(2000).optional(),
  items: z.array(z.object({
    itemType: z.enum(["PART", "SERVICE", "OTHER"]),
    name: z.string().trim().min(2).max(200),
    description: z.string().trim().max(500).optional(),
    quantity: z.coerce.number().positive().max(9999),
    unit: z.string().trim().min(1).max(50),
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
