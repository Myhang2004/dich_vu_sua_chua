import { z } from "zod";

const idSchema = z.string().regex(/^\d+$/, "ID không hợp lệ");
const phoneSchema = z.string().trim().regex(/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/, "Số điện thoại không hợp lệ");

export const createServiceRequestSchema = z.object({
  deviceTypeId: idSchema,
  problemTypeId: idSchema,
  // Chấp nhận tạm trường title từ client cũ nhưng server luôn tự tạo từ danh mục.
  title: z.string().trim().min(5).max(200).optional(),
  description: z.string().trim().min(10).max(5000),
  priority: z.enum(["NORMAL", "URGENT"]).default("NORMAL"),
  preferredStartAt: z.coerce.date(),
  preferredEndAt: z.coerce.date(),
  contactName: z.string().trim().min(2).max(150),
  contactPhone: phoneSchema,
  addressLine: z.string().trim().min(5).max(500),
  addressNote: z.string().trim().max(500).optional(),
  ward: z.string().trim().max(100).optional(),
  district: z.string().trim().max(100).optional(),
  city: z.string().trim().min(2).max(100),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
}).strict().superRefine((data, context) => {
  if (data.preferredEndAt <= data.preferredStartAt) {
    context.addIssue({ code: "custom", path: ["preferredEndAt"], message: "Thời gian kết thúc phải sau thời gian bắt đầu" });
  }
  if (data.preferredStartAt <= new Date()) {
    context.addIssue({ code: "custom", path: ["preferredStartAt"], message: "Thời gian mong muốn phải ở tương lai" });
  }
});

export const serviceRequestIdParamsSchema = z.object({ id: idSchema }).strict();

export const updateWorkStatusSchema = z.object({
  status: z.enum(["TRAVELING", "INSPECTING", "REPAIRING"]),
}).strict();

export const listServiceRequestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(["PENDING", "MATCHING", "AWAITING_BOOKING_CONFIRMATION", "ASSIGNED", "TRAVELING", "INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED", "REPAIRING", "AWAITING_CUSTOMER_CONFIRMATION", "COMPLETED", "CANCELLED", "NO_TECHNICIAN_FOUND"]).optional(),
}).strict();

export type CreateServiceRequestInput = z.infer<typeof createServiceRequestSchema>;
export type ListServiceRequestsQuery = z.infer<typeof listServiceRequestsQuerySchema>;
export type UpdateWorkStatusInput = z.infer<typeof updateWorkStatusSchema>;
