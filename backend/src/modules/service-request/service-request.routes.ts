import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate-request.js";
import { addServiceRequestImagesController, cancelServiceRequestController, createServiceRequestController, getServiceRequestController, listServiceRequestsController, updatePreferredScheduleController, updateServiceLocationController, updateWorkStatusController } from "./service-request.controller.js";
import { requestImageUpload } from "./service-request-image.upload.js";
import { cancelServiceRequestSchema, createServiceRequestSchema, listServiceRequestsQuerySchema, serviceRequestIdParamsSchema, updatePreferredScheduleSchema, updateServiceLocationSchema, updateWorkStatusSchema } from "./service-request.schema.js";

export const serviceRequestRouter = Router();
serviceRequestRouter.use(authenticate);
serviceRequestRouter.post("/", requireRole("CUSTOMER"), validateBody(createServiceRequestSchema), createServiceRequestController);
serviceRequestRouter.post("/:id/images", requireRole("CUSTOMER"), validateParams(serviceRequestIdParamsSchema), requestImageUpload, addServiceRequestImagesController);
serviceRequestRouter.get("/", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateQuery(listServiceRequestsQuerySchema), listServiceRequestsController);
serviceRequestRouter.get("/:id", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateParams(serviceRequestIdParamsSchema), getServiceRequestController);
serviceRequestRouter.patch("/:id/preferred-schedule", requireRole("CUSTOMER"), validateParams(serviceRequestIdParamsSchema), validateBody(updatePreferredScheduleSchema), updatePreferredScheduleController);
serviceRequestRouter.patch("/:id/location", requireRole("CUSTOMER"), validateParams(serviceRequestIdParamsSchema), validateBody(updateServiceLocationSchema), updateServiceLocationController);
serviceRequestRouter.patch("/:id/cancel", requireRole("CUSTOMER"), validateParams(serviceRequestIdParamsSchema), validateBody(cancelServiceRequestSchema), cancelServiceRequestController);
serviceRequestRouter.patch("/:id/work-status", requireRole("TECHNICIAN"), validateParams(serviceRequestIdParamsSchema), validateBody(updateWorkStatusSchema), updateWorkStatusController);
