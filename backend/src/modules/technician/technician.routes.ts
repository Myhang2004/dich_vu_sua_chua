import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams } from "../../middleware/validate-request.js";
import { approveTechnicianController, createMyTimeOffController, deleteMyTimeOffController, getMyProfileController, getMySchedulesController, getMySkillsController, getMyTimeOffsController, listSkillsController, replaceMySchedulesController, replaceMySkillsController, updateMyProfileController } from "./technician.controller.js";
import { approvalSchema, createTimeOffSchema, replaceTechnicianSchedulesSchema, replaceTechnicianSkillsSchema, technicianIdParamsSchema, timeOffIdParamsSchema, updateTechnicianProfileSchema } from "./technician.schema.js";

export const skillsRouter = Router();
skillsRouter.get("/", listSkillsController);

export const technicianRouter = Router();
technicianRouter.use(authenticate, requireRole("TECHNICIAN"));
technicianRouter.get("/me", getMyProfileController);
technicianRouter.patch("/me", validateBody(updateTechnicianProfileSchema), updateMyProfileController);
technicianRouter.get("/me/skills", getMySkillsController);
technicianRouter.put("/me/skills", validateBody(replaceTechnicianSkillsSchema), replaceMySkillsController);
technicianRouter.get("/me/schedules", getMySchedulesController);
technicianRouter.put("/me/schedules", validateBody(replaceTechnicianSchedulesSchema), replaceMySchedulesController);
technicianRouter.get("/me/time-offs", getMyTimeOffsController);
technicianRouter.post("/me/time-offs", validateBody(createTimeOffSchema), createMyTimeOffController);
technicianRouter.delete("/me/time-offs/:id", validateParams(timeOffIdParamsSchema), deleteMyTimeOffController);

export const adminTechnicianRouter = Router();
adminTechnicianRouter.use(authenticate, requireRole("ADMIN"));
adminTechnicianRouter.patch("/:id/approval", validateParams(technicianIdParamsSchema), validateBody(approvalSchema), approveTechnicianController);
