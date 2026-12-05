import { Router } from "express";
import { guardLegacyVettingWrite } from './technician-vetting.runtime.js';
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate-request.js";
import { approveTechnicianController, createMyTimeOffController, deleteMyTimeOffController, getMyProfileController, getMySchedulesController, getMySkillsController, getMyTimeOffsController, getTechnicianForAdminController, listSkillsController, listTechniciansForAdminController, replaceMySchedulesController, replaceMySkillsController, setTechnicianAccountStatusController, updateMyProfileController } from "./technician.controller.js";
import { adminListTechniciansQuerySchema, approvalSchema, createTimeOffSchema, replaceTechnicianSchedulesSchema, replaceTechnicianSkillsSchema, technicianAccountStatusSchema, technicianIdParamsSchema, timeOffIdParamsSchema, updateTechnicianProfileSchema } from "./technician.schema.js";

export const skillsRouter = Router();
skillsRouter.get("/", listSkillsController);

export const technicianRouter = Router();
technicianRouter.use(authenticate, requireRole("TECHNICIAN"));
technicianRouter.get("/me", getMyProfileController);
technicianRouter.patch("/me", guardLegacyVettingWrite, validateBody(updateTechnicianProfileSchema), updateMyProfileController);
technicianRouter.get("/me/skills", getMySkillsController);
technicianRouter.put("/me/skills", guardLegacyVettingWrite, validateBody(replaceTechnicianSkillsSchema), replaceMySkillsController);
technicianRouter.get("/me/schedules", getMySchedulesController);
technicianRouter.put("/me/schedules", validateBody(replaceTechnicianSchedulesSchema), replaceMySchedulesController);
technicianRouter.get("/me/time-offs", getMyTimeOffsController);
technicianRouter.post("/me/time-offs", validateBody(createTimeOffSchema), createMyTimeOffController);
technicianRouter.delete("/me/time-offs/:id", validateParams(timeOffIdParamsSchema), deleteMyTimeOffController);

export const adminTechnicianRouter = Router();
adminTechnicianRouter.use(authenticate, requireRole("ADMIN"));
adminTechnicianRouter.get("/", validateQuery(adminListTechniciansQuerySchema), listTechniciansForAdminController);
adminTechnicianRouter.get("/:id", validateParams(technicianIdParamsSchema), getTechnicianForAdminController);
adminTechnicianRouter.patch("/:id/approval", guardLegacyVettingWrite, validateParams(technicianIdParamsSchema), validateBody(approvalSchema), approveTechnicianController);
adminTechnicianRouter.patch("/:id/account-status", validateParams(technicianIdParamsSchema), validateBody(technicianAccountStatusSchema), setTechnicianAccountStatusController);
