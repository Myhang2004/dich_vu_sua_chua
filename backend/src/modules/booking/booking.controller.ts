import type { RequestHandler } from "express";
import { AppError } from "../../shared/errors/app-error.js";
import type { ListBookingsQuery } from "./booking.schema.js";
import { cancelBooking, createBooking, getBooking, listBookings, respondBooking } from "./booking.service.js";

function identity(request: Parameters<RequestHandler>[0]) {
  if (!request.auth) throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu xác thực");
  return { userId: request.auth.userId, role: request.auth.role };
}
export const createBookingController: RequestHandler = async (request, response) => { response.status(201).json({ success: true, data: await createBooking(request.params.id as string, request.body.technicianMatchId as string, identity(request)) }); };
export const getBookingController: RequestHandler = async (request, response) => { response.json({ success: true, data: await getBooking(request.params.id as string, identity(request)) }); };
export const listBookingsController: RequestHandler = async (request, response) => { response.json({ success: true, data: await listBookings(response.locals.validatedQuery as ListBookingsQuery, identity(request)) }); };
export const respondBookingController: RequestHandler = async (request, response) => { response.json({ success: true, data: await respondBooking(request.params.id as string, request.body.decision as "ACCEPTED" | "REJECTED", request.body.rejectionReason as string | undefined, identity(request)) }); };
export const cancelBookingController: RequestHandler = async (request, response) => { response.json({ success: true, data: await cancelBooking(request.params.id as string, request.body.reason as string, identity(request)) }); };
