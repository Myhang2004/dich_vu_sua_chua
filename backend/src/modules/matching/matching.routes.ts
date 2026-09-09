import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams } from "../../middleware/validate-request.js";
import { createConfigController, getActiveConfigController, getLatestMatchesController, runMatchingController } from "./matching.controller.js";
import { createMatchingConfigSchema, matchingRequestParamsSchema } from "./matching.schema.js";

export const matchingRouter = Router({ mergeParams: true });
matchingRouter.use(authenticate, requireRole("CUSTOMER", "ADMIN"));
matchingRouter.post("/", validateParams(matchingRequestParamsSchema), runMatchingController);
matchingRouter.get("/", validateParams(matchingRequestParamsSchema), getLatestMatchesController);

export const adminMatchingRouter = Router();
adminMatchingRouter.use(authenticate, requireRole("ADMIN"));
adminMatchingRouter.get("/active", getActiveConfigController);
adminMatchingRouter.post("/", validateBody(createMatchingConfigSchema), createConfigController);
