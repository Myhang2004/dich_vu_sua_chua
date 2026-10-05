import { z } from "zod";
const idSchema=z.string().regex(/^\d+$/,"ID không hợp lệ");
export const adminUserIdParamsSchema=z.object({id:idSchema}).strict();
export const adminListUsersQuerySchema=z.object({search:z.string().trim().max(100).optional(),status:z.enum(["ACTIVE","BLOCKED","INACTIVE"]).optional(),page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(50).default(10)}).strict();
export const adminUserStatusSchema=z.object({status:z.enum(["ACTIVE","BLOCKED"])}).strict();
export type AdminListUsersQuery=z.infer<typeof adminListUsersQuerySchema>;
