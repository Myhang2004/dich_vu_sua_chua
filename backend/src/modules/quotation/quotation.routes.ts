import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams } from "../../middleware/validate-request.js";
import { createQuotationController, getLatestQuotationController, respondQuotationController } from "./quotation.controller.js";
import { createQuotationSchema, quotationParamsSchema, respondQuotationSchema, serviceRequestQuotationParamsSchema } from "./quotation.schema.js";

export const serviceRequestQuotationRouter = Router({ mergeParams:true });
serviceRequestQuotationRouter.use(authenticate);
serviceRequestQuotationRouter.post("/", requireRole("TECHNICIAN"), validateParams(serviceRequestQuotationParamsSchema), validateBody(createQuotationSchema), createQuotationController);
serviceRequestQuotationRouter.get("/latest", requireRole("CUSTOMER","TECHNICIAN","ADMIN"), validateParams(serviceRequestQuotationParamsSchema), getLatestQuotationController);
export const quotationRouter = Router();
quotationRouter.use(authenticate);
quotationRouter.patch("/:id/respond", requireRole("CUSTOMER"), validateParams(quotationParamsSchema), validateBody(respondQuotationSchema), respondQuotationController);
