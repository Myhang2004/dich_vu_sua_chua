import { z } from "zod";
const id=z.string().regex(/^\d+$/,"ID không hợp lệ");
export const completionParamsSchema=z.object({id}).strict();
export const submitCompletionSchema=z.object({workPerformed:z.string().trim().min(10).max(5000),completionNote:z.string().trim().max(2000).optional(),warrantyDays:z.coerce.number().int().min(0).max(3650).default(0)}).strict();
export const confirmCompletionSchema=z.object({customerFeedback:z.string().trim().max(2000).optional()}).strict();
export const createReviewSchema=z.object({rating:z.coerce.number().int().min(1).max(5),punctualityRating:z.coerce.number().int().min(1).max(5).optional(),qualityRating:z.coerce.number().int().min(1).max(5).optional(),attitudeRating:z.coerce.number().int().min(1).max(5).optional(),comment:z.string().trim().max(2000).optional()}).strict();
export type SubmitCompletionInput=z.infer<typeof submitCompletionSchema>;
export type ConfirmCompletionInput=z.infer<typeof confirmCompletionSchema>;
export type CreateReviewInput=z.infer<typeof createReviewSchema>;
