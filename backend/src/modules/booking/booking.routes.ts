import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { validateBody, validateParams, validateQuery } from "../../middleware/validate-request.js";
import { bookingParamsSchema, cancelBookingSchema, createBookingSchema, listBookingsQuerySchema, respondBookingSchema, serviceRequestBookingParamsSchema } from "./booking.schema.js";
import { cancelBookingController, createBookingController, getBookingController, listBookingsController, respondBookingController } from "./booking.controller.js";

export const serviceRequestBookingRouter = Router({ mergeParams: true });
serviceRequestBookingRouter.use(authenticate, requireRole("CUSTOMER"));
serviceRequestBookingRouter.post("/", validateParams(serviceRequestBookingParamsSchema), validateBody(createBookingSchema), createBookingController);

export const bookingRouter = Router();
bookingRouter.use(authenticate);
bookingRouter.get("/", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateQuery(listBookingsQuerySchema), listBookingsController);
bookingRouter.get("/:id", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateParams(bookingParamsSchema), getBookingController);
bookingRouter.patch("/:id/respond", requireRole("TECHNICIAN"), validateParams(bookingParamsSchema), validateBody(respondBookingSchema), respondBookingController);
bookingRouter.patch("/:id/cancel", requireRole("CUSTOMER", "TECHNICIAN", "ADMIN"), validateParams(bookingParamsSchema), validateBody(cancelBookingSchema), cancelBookingController);
