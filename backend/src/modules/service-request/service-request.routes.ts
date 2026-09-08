import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate-request.js";
import { createServiceRequestController, getServiceRequestController, listServiceRequestsController } from "./service-request.controller.js";
import { createServiceRequestSchema, listServiceRequestsQuerySchema, serviceRequestIdParamsSchema } from "./service-request.schema.js";

export const serviceRequestRouter = Router();
serviceRequestRouter.use(authenticate);
serviceRequestRouter.post("/", requireRole("CUSTOMER"), validateBody(createServiceRequestSchema), createServiceRequestController);
serviceRequestRouter.get("/", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateQuery(listServiceRequestsQuerySchema), listServiceRequestsController);
serviceRequestRouter.get("/:id", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateParams(serviceRequestIdParamsSchema), getServiceRequestController);
