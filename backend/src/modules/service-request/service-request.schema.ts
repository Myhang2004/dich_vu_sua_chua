import { z } from "zod";

const idSchema = z.string().regex(/^\d+$/, "ID không hợp lệ");
const phoneSchema = z.string().trim().regex(/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/, "Số điện thoại không hợp lệ");
const isDaNang = (city: string) => city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().includes("da nang");
const isWithinDaNang = (latitude: number, longitude: number) => latitude >= 15.80 && latitude <= 16.30 && longitude >= 107.80 && longitude <= 108.50;
function validateLocation(data: { city: string; latitude: number; longitude: number }, context: z.RefinementCtx) {
  if (isDaNang(data.city) && !isWithinDaNang(data.latitude, data.longitude)) {
    context.addIssue({ code: "custom", path: ["latitude"], message: "Vị trí trên bản đồ phải thuộc khu vực Đà Nẵng" });
  }
}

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
  validateLocation(data, context);
  if (data.preferredEndAt <= data.preferredStartAt) {
    context.addIssue({ code: "custom", path: ["preferredEndAt"], message: "Thời gian kết thúc phải sau thời gian bắt đầu" });
  }
  if (data.preferredStartAt <= new Date()) {
    context.addIssue({ code: "custom", path: ["preferredStartAt"], message: "Thời gian mong muốn phải ở tương lai" });
  }
});

export const updateServiceLocationSchema = z.object({
  addressLine: z.string().trim().min(5).max(500),
  addressNote: z.string().trim().max(500).optional(),
  ward: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  city: z.string().trim().min(2).max(100),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
}).strict().superRefine(validateLocation);

export const serviceRequestIdParamsSchema = z.object({ id: idSchema }).strict();

export const updateWorkStatusSchema = z.object({
  status: z.enum(["TRAVELING", "INSPECTING", "REPAIRING"]),
}).strict();

export const updatePreferredScheduleSchema = z.object({
  preferredStartAt: z.coerce.date(),
  preferredEndAt: z.coerce.date(),
}).strict().superRefine((data, context) => {
  if (data.preferredEndAt <= data.preferredStartAt) context.addIssue({ code: "custom", path: ["preferredEndAt"], message: "Thời gian kết thúc phải sau thời gian bắt đầu" });
  if (data.preferredStartAt <= new Date()) context.addIssue({ code: "custom", path: ["preferredStartAt"], message: "Thời gian mong muốn phải ở tương lai" });
});

export const cancelServiceRequestSchema = z.object({
  reason: z.string().trim().min(5, "Lý do hủy cần ít nhất 5 ký tự").max(500),
}).strict();

export const listServiceRequestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(["PENDING", "MATCHING", "AWAITING_BOOKING_CONFIRMATION", "ASSIGNED", "TRAVELING", "INSPECTING", "AWAITING_QUOTE_APPROVAL", "QUOTE_APPROVED", "REPAIRING", "AWAITING_CUSTOMER_CONFIRMATION", "COMPLETED", "CANCELLED", "NO_TECHNICIAN_FOUND","REPAIR_DECLINED","CLOSED"]).optional(),
}).strict();

export type CreateServiceRequestInput = z.infer<typeof createServiceRequestSchema>;
export type ListServiceRequestsQuery = z.infer<typeof listServiceRequestsQuerySchema>;
export type UpdateWorkStatusInput = z.infer<typeof updateWorkStatusSchema>;
export type UpdatePreferredScheduleInput = z.infer<typeof updatePreferredScheduleSchema>;
export type UpdateServiceLocationInput = z.infer<typeof updateServiceLocationSchema>;
export type CancelServiceRequestInput = z.infer<typeof cancelServiceRequestSchema>;
