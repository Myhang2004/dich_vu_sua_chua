import { z } from "zod";

const idSchema = z.string().regex(/^\d+$/, "ID không hợp lệ");
const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Giờ phải có dạng HH:mm");

export const technicianIdParamsSchema = z.object({ id: idSchema }).strict();
export const timeOffIdParamsSchema = z.object({ id: idSchema }).strict();

export const updateTechnicianProfileSchema = z.object({
  bio: z.string().trim().max(5000).nullable().optional(),
  experienceYears: z.coerce.number().int().min(0).max(60).optional(),
  serviceRadiusKm: z.coerce.number().min(1).max(100).optional(),
  baseLatitude: z.coerce.number().min(-90).max(90).optional(),
  baseLongitude: z.coerce.number().min(-180).max(180).optional(),
  workingStatus: z.enum(["OFFLINE", "AVAILABLE", "BUSY"]).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, "Phải có ít nhất một trường cần cập nhật");

export const replaceTechnicianSkillsSchema = z.object({ skills: z.array(z.object({
  skillId: idSchema,
  proficiencyLevel: z.enum(["BASIC", "INTERMEDIATE", "ADVANCED", "EXPERT"]),
  experienceYears: z.coerce.number().int().min(0).max(60),
}).strict()).max(50).superRefine((items, context) => {
  const ids = new Set<string>();
  items.forEach((item, index) => {
    if (ids.has(item.skillId)) context.addIssue({ code: "custom", path: [index, "skillId"], message: "Kỹ năng bị trùng" });
    ids.add(item.skillId);
  });
}) }).strict();

export const replaceTechnicianSchedulesSchema = z.object({ schedules: z.array(z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: timeSchema,
  endTime: timeSchema,
}).strict().refine((item) => item.endTime > item.startTime, { path: ["endTime"], message: "Giờ kết thúc phải sau giờ bắt đầu" })).max(21).superRefine((items, context) => {
  for (const day of new Set(items.map((item) => item.dayOfWeek))) {
    const periods = items.filter((item) => item.dayOfWeek === day).sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let index = 1; index < periods.length; index += 1) {
      if (periods[index]!.startTime < periods[index - 1]!.endTime) context.addIssue({ code: "custom", message: `Lịch làm việc thứ ${day} bị chồng chéo` });
    }
  }
}) }).strict();

export const createTimeOffSchema = z.object({
  startAt: z.coerce.date(), endAt: z.coerce.date(), reason: z.string().trim().max(500).optional(),
}).strict().superRefine((data, context) => {
  if (data.endAt <= data.startAt) context.addIssue({ code: "custom", path: ["endAt"], message: "Thời gian kết thúc phải sau thời gian bắt đầu" });
  if (data.endAt <= new Date()) context.addIssue({ code: "custom", path: ["endAt"], message: "Thời gian nghỉ phải ở tương lai" });
});

export const approvalSchema = z.object({ status: z.enum(["APPROVED", "REJECTED"]) }).strict();
export const technicianAccountStatusSchema = z.object({ status: z.enum(["ACTIVE", "BLOCKED"]) }).strict();
export const adminListTechniciansQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
}).strict();

export type UpdateTechnicianProfileInput = z.infer<typeof updateTechnicianProfileSchema>;
export type ReplaceTechnicianSkillsInput = z.infer<typeof replaceTechnicianSkillsSchema>;
export type ReplaceTechnicianSchedulesInput = z.infer<typeof replaceTechnicianSchedulesSchema>;
export type CreateTimeOffInput = z.infer<typeof createTimeOffSchema>;
export type AdminListTechniciansQuery = z.infer<typeof adminListTechniciansQuerySchema>;
