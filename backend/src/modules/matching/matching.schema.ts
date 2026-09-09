import { z } from "zod";

export const matchingRequestParamsSchema = z.object({ id: z.string().regex(/^\d+$/, "ID không hợp lệ") }).strict();

export const createMatchingConfigSchema = z.object({
  version: z.coerce.number().int().min(1),
  skillWeight: z.coerce.number().min(0).max(1),
  distanceWeight: z.coerce.number().min(0).max(1),
  availabilityWeight: z.coerce.number().min(0).max(1),
  ratingWeight: z.coerce.number().min(0).max(1),
  workloadWeight: z.coerce.number().min(0).max(1),
  maxDistanceKm: z.coerce.number().min(1).max(100).default(15),
  minimumReviewCount: z.coerce.number().int().min(1).max(1000).default(10),
  defaultGlobalRating: z.coerce.number().min(0).max(5).default(4.5),
  resultLimit: z.coerce.number().int().min(1).max(20).default(5),
}).strict().superRefine((data, context) => {
  const total = data.skillWeight + data.distanceWeight + data.availabilityWeight + data.ratingWeight + data.workloadWeight;
  if (Math.abs(total - 1) > 0.0001) context.addIssue({ code: "custom", message: "Tổng các trọng số phải bằng 1" });
});

export type CreateMatchingConfigInput = z.infer<typeof createMatchingConfigSchema>;
