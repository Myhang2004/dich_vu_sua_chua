import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate-request.js";
import { createServiceRequestController, getServiceRequestController, listServiceRequestsController, updateWorkStatusController } from "./service-request.controller.js";
import { createServiceRequestSchema, listServiceRequestsQuerySchema, serviceRequestIdParamsSchema, updateWorkStatusSchema } from "./service-request.schema.js";

export const serviceRequestRouter = Router();
serviceRequestRouter.use(authenticate);
serviceRequestRouter.post("/", requireRole("CUSTOMER"), validateBody(createServiceRequestSchema), createServiceRequestController);
serviceRequestRouter.get("/", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateQuery(listServiceRequestsQuerySchema), listServiceRequestsController);
serviceRequestRouter.get("/:id", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateParams(serviceRequestIdParamsSchema), getServiceRequestController);
serviceRequestRouter.patch("/:id/work-status", requireRole("TECHNICIAN"), validateParams(serviceRequestIdParamsSchema), validateBody(updateWorkStatusSchema), updateWorkStatusController);
