import type { RequestHandler } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import { addServiceRequestImages, cancelServiceRequest, createServiceRequest, getServiceRequest, listServiceRequests, updatePreferredSchedule, updateServiceLocation, updateWorkStatus } from "./service-request.service.js";
import type { CancelServiceRequestInput, CreateServiceRequestInput, ListServiceRequestsQuery, UpdatePreferredScheduleInput, UpdateServiceLocationInput, UpdateWorkStatusInput } from "./service-request.schema.js";

function identity(request: Parameters<RequestHandler>[0]) {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
  return { userId: request.auth.userId, role: request.auth.role };
}

export const createServiceRequestController: RequestHandler = async (request, response) => {
  const data = await createServiceRequest(request.body as CreateServiceRequestInput, identity(request));
  response.status(201).json({ success: true, data });
};

export const addServiceRequestImagesController: RequestHandler = async (request, response) => {
  const data = await addServiceRequestImages(request.params.id as string, request.files as Express.Multer.File[], identity(request));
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

export const updateWorkStatusController: RequestHandler = async (request, response) => {
  const data = await updateWorkStatus(request.params.id as string, request.body as UpdateWorkStatusInput, identity(request));
  response.status(200).json({ success: true, data });
};

export const updatePreferredScheduleController: RequestHandler = async (request, response) => {
  const data = await updatePreferredSchedule(request.params.id as string, request.body as UpdatePreferredScheduleInput, identity(request));
  response.status(200).json({ success: true, data });
};

export const updateServiceLocationController: RequestHandler = async (request, response) => {
  const data = await updateServiceLocation(request.params.id as string, request.body as UpdateServiceLocationInput, identity(request));
  response.status(200).json({ success: true, data });
};
export const cancelServiceRequestController: RequestHandler = async (request, response) => {
  const data = await cancelServiceRequest(request.params.id as string, request.body as CancelServiceRequestInput, identity(request));
  response.status(200).json({ success: true, data });
};
