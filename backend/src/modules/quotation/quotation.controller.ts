import type { RequestHandler } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import type { CreateQuotationInput, RespondQuotationInput } from "./quotation.schema.js";
import { createQuotation, getLatestQuotation, respondQuotation } from "./quotation.service.js";

function identity(request: Parameters<RequestHandler>[0]) { if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực"); return { userId: request.auth.userId, role: request.auth.role }; }
export const createQuotationController: RequestHandler = async (request,response) => { response.status(201).json({ success:true, data:await createQuotation(request.params.id as string, request.body as CreateQuotationInput, identity(request)) }); };
export const getLatestQuotationController: RequestHandler = async (request,response) => { response.json({ success:true, data:await getLatestQuotation(request.params.id as string, identity(request)) }); };
export const respondQuotationController: RequestHandler = async (request,response) => { response.json({ success:true, data:await respondQuotation(request.params.id as string, request.body as RespondQuotationInput, identity(request)) }); };
