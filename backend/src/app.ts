import cookieParser from "cookie-parser";
import { customerPortraitRouter } from './modules/admin-user/customer-portrait.routes.js';
import { mainVettingRouter } from './modules/technician/technician-vetting.runtime.js';
import {incidentAiRouter} from './modules/incident-ai/incident-ai.routes.js';
import {incidentAiAdminRouter} from './modules/incident-ai/incident-ai.admin-routes.js';
import {paypalRouter} from './modules/payment/paypal.routes.js';
import {reviewVoucherRouter} from './modules/payment/review-voucher.routes.js';
import cors from "cors";
import express, { Router } from "express";
import path from "node:path";
import {apiReadRateLimiter,apiWriteRateLimiter} from './middleware/api-rate-limit.js';
import helmet from "helmet";

import { env } from "./config/env.js";
import {financeRouter} from './modules/finance/finance.routes.js';
import {locationRouter} from './modules/location/location.routes.js';
import { assignmentRouter } from "./modules/assignment/assignment.routes.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestContext } from "./middleware/request-context.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { serviceRequestRouter } from "./modules/service-request/service-request.routes.js";
import { adminTechnicianRouter, skillsRouter, technicianRouter } from "./modules/technician/technician.routes.js";
import { adminMatchingRouter, matchingRouter } from "./modules/matching/matching.routes.js";
import { bookingRouter, serviceRequestBookingRouter } from "./modules/booking/booking.routes.js";
import { adminCatalogRouter, catalogRouter } from "./modules/catalog/catalog.routes.js";
import { quotationRouter, serviceRequestQuotationRouter,inspectionPaymentAdminRouter } from "./modules/quotation/quotation.routes.js";
import { completionRouter, reviewRouter } from "./modules/completion/completion.routes.js";
import { adminDashboardRouter } from "./modules/admin-dashboard/admin-dashboard.routes.js";
import { adminUserRouter } from "./modules/admin-user/admin-user.routes.js";
import { adminRequestRouter } from "./modules/admin-request/admin-request.routes.js";

export const app = express();
const apiRouter = Router();

app.disable("x-powered-by");
app.disable("etag");
app.set("trust proxy", env.TRUST_PROXY ? 1 : false);

app.use(helmet());
app.use(requestContext);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Request-Id", "Idempotency-Key"],
    exposedHeaders: ["X-Request-Id", "RateLimit", "Retry-After"],
    maxAge: 600,
  }),
);

app.use(cookieParser());
app.use(apiReadRateLimiter,apiWriteRateLimiter);
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads"), {
  dotfiles: "deny",
  fallthrough: false,
  maxAge: "1d",
  setHeaders(response) { response.setHeader("Cross-Origin-Resource-Policy", "cross-origin"); },
}));
app.use(express.json({ limit: env.REQUEST_BODY_LIMIT, strict: true }));
app.use(
  express.urlencoded({
    extended: false,
    limit: env.REQUEST_BODY_LIMIT,
    parameterLimit: 100,
  }),
);

apiRouter.get("/health", (_request, response) => {
  response.status(200).json({
    success: true,
    data: { status: "ok" },
  });
});

apiRouter.use("/auth", authRouter);
apiRouter.use('/finance',financeRouter);
apiRouter.use('/incident-ai',incidentAiRouter);
apiRouter.use('/admin/incident-ai',incidentAiAdminRouter);
apiRouter.use('/payments/paypal',paypalRouter);
apiRouter.use('/vouchers',reviewVoucherRouter);
apiRouter.use('/locations',locationRouter);
apiRouter.use("/assignment",assignmentRouter);
apiRouter.use("/service-requests", serviceRequestRouter);
apiRouter.use("/catalog", catalogRouter);
apiRouter.use("/admin/catalog", adminCatalogRouter);
apiRouter.use("/admin/dashboard", adminDashboardRouter);
apiRouter.use("/admin/users", adminUserRouter);
apiRouter.use('/customer-portraits', customerPortraitRouter);
apiRouter.use("/admin/requests", adminRequestRouter);
apiRouter.use("/skills", skillsRouter);
apiRouter.use("/technicians", technicianRouter);
apiRouter.use('/technician-vetting', mainVettingRouter);
apiRouter.use("/admin/technicians", adminTechnicianRouter);
apiRouter.use("/service-requests/:id/matches", matchingRouter);
apiRouter.use("/admin/matching-configs", adminMatchingRouter);
apiRouter.use("/service-requests/:id/bookings", serviceRequestBookingRouter);
apiRouter.use("/bookings", bookingRouter);
apiRouter.use("/service-requests/:id/quotations", serviceRequestQuotationRouter);
apiRouter.use("/quotations", quotationRouter);
apiRouter.use('/admin/inspection-transfers',inspectionPaymentAdminRouter);
apiRouter.use("/service-requests/:id/completion", completionRouter);
apiRouter.use("/service-requests/:id/reviews", reviewRouter);

app.use(env.API_PREFIX, apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);
