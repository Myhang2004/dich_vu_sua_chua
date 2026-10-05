import type { RequestHandler } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import type { CreateTimeOffInput, ReplaceTechnicianSchedulesInput, ReplaceTechnicianSkillsInput, UpdateTechnicianProfileInput } from "./technician.schema.js";
import { createMyTimeOff, deleteMyTimeOff, getMyProfile, getMySchedules, getMySkills, getMyTimeOffs, getTechnicianForAdmin, listActiveSkills, listTechniciansForAdmin, replaceMySchedules, replaceMySkills, setTechnicianAccountStatus, setTechnicianApproval, updateMyProfile } from "./technician.service.js";
import type { AdminListTechniciansQuery } from "./technician.schema.js";

function userId(request: Parameters<RequestHandler>[0]) {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
  return request.auth.userId;
}

export const listSkillsController: RequestHandler = async (_request, response) => { response.json({ success: true, data: await listActiveSkills() }); };
export const getMyProfileController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getMyProfile(userId(request)) }); };
export const updateMyProfileController: RequestHandler = async (request, response) => { response.json({ success: true, data: await updateMyProfile(userId(request), request.body as UpdateTechnicianProfileInput) }); };
export const getMySkillsController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getMySkills(userId(request)) }); };
export const replaceMySkillsController: RequestHandler = async (request, response) => { response.json({ success: true, data: await replaceMySkills(userId(request), request.body as ReplaceTechnicianSkillsInput) }); };
export const getMySchedulesController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getMySchedules(userId(request)) }); };
export const replaceMySchedulesController: RequestHandler = async (request, response) => { response.json({ success: true, data: await replaceMySchedules(userId(request), request.body as ReplaceTechnicianSchedulesInput) }); };
export const getMyTimeOffsController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getMyTimeOffs(userId(request)) }); };
export const createMyTimeOffController: RequestHandler = async (request, response) => { response.status(201).json({ success: true, data: await createMyTimeOff(userId(request), request.body as CreateTimeOffInput) }); };
export const deleteMyTimeOffController: RequestHandler = async (request, response) => { await deleteMyTimeOff(userId(request), request.params.id as string); response.status(204).end(); };
export const approveTechnicianController: RequestHandler = async (request, response) => { response.json({ success: true, data: await setTechnicianApproval(request.params.id as string, request.body.status as "APPROVED" | "REJECTED", userId(request), request.ip ?? null) }); };
export const listTechniciansForAdminController: RequestHandler = async (_request, response) => { response.json({ success: true, data: await listTechniciansForAdmin(response.locals.validatedQuery as AdminListTechniciansQuery) }); };
export const getTechnicianForAdminController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getTechnicianForAdmin(request.params.id as string) }); };
export const setTechnicianAccountStatusController: RequestHandler = async (request, response) => { response.json({ success: true, data: await setTechnicianAccountStatus(request.params.id as string, request.body.status as "ACTIVE" | "BLOCKED", userId(request), request.ip ?? null) }); };
