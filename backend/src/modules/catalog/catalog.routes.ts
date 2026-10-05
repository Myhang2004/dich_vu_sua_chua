import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams } from "../../middleware/validate-request.js";
import { createDeviceTypeController, createProblemTypeController, listAdminCatalogController, listDeviceTypesController, listProblemTypesController, updateDeviceTypeController, updateProblemTypeController } from "./catalog.controller.js";
import { catalogIdParamsSchema, createDeviceTypeSchema, createProblemTypeSchema, updateDeviceTypeSchema, updateProblemTypeSchema } from "./catalog.schema.js";

export const catalogRouter = Router();
catalogRouter.get("/device-types", listDeviceTypesController);
catalogRouter.get("/device-types/:id/problem-types", validateParams(catalogIdParamsSchema), listProblemTypesController);

export const adminCatalogRouter = Router();
adminCatalogRouter.use(authenticate, requireRole("ADMIN"));
adminCatalogRouter.get("/", listAdminCatalogController);
adminCatalogRouter.post("/device-types", validateBody(createDeviceTypeSchema), createDeviceTypeController);
adminCatalogRouter.patch("/device-types/:id", validateParams(catalogIdParamsSchema), validateBody(updateDeviceTypeSchema), updateDeviceTypeController);
adminCatalogRouter.post("/problem-types", validateBody(createProblemTypeSchema), createProblemTypeController);
adminCatalogRouter.patch("/problem-types/:id", validateParams(catalogIdParamsSchema), validateBody(updateProblemTypeSchema), updateProblemTypeController);
