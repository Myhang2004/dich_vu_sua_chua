import type { RequestHandler } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import { createServiceRequest, getServiceRequest, listServiceRequests } from "./service-request.service.js";
import type { CreateServiceRequestInput, ListServiceRequestsQuery } from "./service-request.schema.js";

function identity(request: Parameters<RequestHandler>[0]) {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
  return { userId: request.auth.userId, role: request.auth.role };
}

export const createServiceRequestController: RequestHandler = async (request, response) => {
  const data = await createServiceRequest(request.body as CreateServiceRequestInput, identity(request));
  response.status(201).json({ success: true, data });
};

export const listServiceRequestsController: RequestHandler = async (request, response) => {
  const data = await listServiceRequests(response.locals.validatedQuery as ListServiceRequestsQuery, identity(request));
  response.status(200).json({ success: true, data });
};

export const getServiceRequestController: RequestHandler = async (request, response) => {
  const data = await getServiceRequest(request.params.id as string, identity(request));
  response.status(200).json({ success: true, data });
};
