import { z } from "zod";

const statuses = ["PENDING","MATCHING","AWAITING_BOOKING_CONFIRMATION","ASSIGNED","TRAVELING","INSPECTING","AWAITING_QUOTE_APPROVAL","QUOTE_APPROVED","REPAIRING","AWAITING_CUSTOMER_CONFIRMATION","COMPLETED","CANCELLED","NO_TECHNICIAN_FOUND","REPAIR_DECLINED","CLOSED"] as const;
export const adminRequestIdParamsSchema=z.object({id:z.string().regex(/^\d+$/,"ID không hợp lệ")}).strict();
export const adminRequestListQuerySchema=z.object({
  search:z.string().trim().max(150).optional(),status:z.enum(statuses).optional(),deviceTypeId:z.string().regex(/^\d+$/).optional(),
  page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(50).default(10),
}).strict();
export type AdminRequestListQuery=z.infer<typeof adminRequestListQuerySchema>;
