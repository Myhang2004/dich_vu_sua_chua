import type { RequestHandler } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import type { CreateMatchingConfigInput } from "./matching.schema.js";
import { createMatchingConfig, getActiveMatchingConfig, getLatestMatches, runMatching } from "./matching.service.js";

function identity(request: Parameters<RequestHandler>[0]) {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
  return { userId: request.auth.userId, role: request.auth.role };
}

export const runMatchingController: RequestHandler = async (request, response) => { response.status(201).json({ success: true, data: await runMatching(request.params.id as string, identity(request)) }); };
export const getLatestMatchesController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getLatestMatches(request.params.id as string, identity(request)) }); };
export const getActiveConfigController: RequestHandler = async (_request, response) => { response.json({ success: true, data: await getActiveMatchingConfig() }); };
export const createConfigController: RequestHandler = async (request, response) => { response.status(201).json({ success: true, data: await createMatchingConfig(request.body as CreateMatchingConfigInput, identity(request), request.ip ?? null) }); };
