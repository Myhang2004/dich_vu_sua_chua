import { z } from "zod";

const idSchema = z.string().regex(/^\d+$/, "ID không hợp lệ");

export const catalogIdParamsSchema = z.object({ id: idSchema }).strict();

export const createDeviceTypeSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(5000).optional(),
  iconUrl: z.string().trim().url().max(500).optional(),
  inspectionFee: z.coerce.number().min(0).max(10_000_000).default(0),
}).strict();

export const updateDeviceTypeSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  iconUrl: z.string().trim().url().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  inspectionFee: z.coerce.number().min(0).max(10_000_000).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, "Phải có ít nhất một trường cần cập nhật");

export const createProblemTypeSchema = z.object({
  deviceTypeId: idSchema,
  name: z.string().trim().min(2).max(200),
  description: z.string().trim().max(5000).optional(),
  estimatedDurationMinutes: z.coerce.number().int().min(15).max(1440),
  requiredSkillIds: z.array(idSchema).max(20).default([]).refine((ids) => new Set(ids).size === ids.length, "Kỹ năng bị trùng"),
}).strict();

export const updateProblemTypeSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  estimatedDurationMinutes: z.coerce.number().int().min(15).max(1440).optional(),
  isActive: z.boolean().optional(),
  requiredSkillIds: z.array(idSchema).max(20).refine((ids) => new Set(ids).size === ids.length, "Kỹ năng bị trùng").optional(),
}).strict().refine((data) => Object.keys(data).length > 0, "Phải có ít nhất một trường cần cập nhật");

export type CreateDeviceTypeInput = z.infer<typeof createDeviceTypeSchema>;
export type UpdateDeviceTypeInput = z.infer<typeof updateDeviceTypeSchema>;
export type CreateProblemTypeInput = z.infer<typeof createProblemTypeSchema>;
export type UpdateProblemTypeInput = z.infer<typeof updateProblemTypeSchema>;
