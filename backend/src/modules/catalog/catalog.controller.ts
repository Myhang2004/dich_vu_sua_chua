import type { RequestHandler } from "express";
import { hashUserAgent } from "../../shared/security/request-fingerprint.js";
import { AppError } from "../../shared/errors/app-error.js";
import type { CreateDeviceTypeInput, CreateProblemTypeInput, UpdateDeviceTypeInput, UpdateProblemTypeInput } from "./catalog.schema.js";
import { createDeviceType, createProblemType, listActiveDeviceTypes, listActiveProblemTypes, listCatalogForAdmin, updateDeviceType, updateProblemType } from "./catalog.service.js";

function adminContext(request: Parameters<RequestHandler>[0]) {
  if (!request.auth || request.auth.role !== "ADMIN") throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này");
  return { adminUserId: request.auth.userId, ipAddress: request.ip ?? null, userAgentHash: hashUserAgent(request.header("user-agent")) };
}

export const listDeviceTypesController: RequestHandler = async (_request, response) => { response.json({ success: true, data: await listActiveDeviceTypes() }); };
export const listProblemTypesController: RequestHandler = async (request, response) => { response.json({ success: true, data: await listActiveProblemTypes(request.params.id as string) }); };
export const listAdminCatalogController: RequestHandler = async (_request, response) => { response.json({ success: true, data: await listCatalogForAdmin() }); };
export const createDeviceTypeController: RequestHandler = async (request, response) => { response.status(201).json({ success: true, data: await createDeviceType(request.body as CreateDeviceTypeInput, adminContext(request)) }); };
export const updateDeviceTypeController: RequestHandler = async (request, response) => { response.json({ success: true, data: await updateDeviceType(request.params.id as string, request.body as UpdateDeviceTypeInput, adminContext(request)) }); };
export const createProblemTypeController: RequestHandler = async (request, response) => { response.status(201).json({ success: true, data: await createProblemType(request.body as CreateProblemTypeInput, adminContext(request)) }); };
export const updateProblemTypeController: RequestHandler = async (request, response) => { response.json({ success: true, data: await updateProblemType(request.params.id as string, request.body as UpdateProblemTypeInput, adminContext(request)) }); };
