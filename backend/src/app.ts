import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";

import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { requestContext } from "./middleware/request-context.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { serviceRequestRouter } from "./modules/service-request/service-request.routes.js";
import { adminTechnicianRouter, skillsRouter, technicianRouter } from "./modules/technician/technician.routes.js";
import { adminMatchingRouter, matchingRouter } from "./modules/matching/matching.routes.js";
import { bookingRouter, serviceRequestBookingRouter } from "./modules/booking/booking.routes.js";
import { adminCatalogRouter, catalogRouter } from "./modules/catalog/catalog.routes.js";
import { quotationRouter, serviceRequestQuotationRouter } from "./modules/quotation/quotation.routes.js";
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
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Có quá nhiều yêu cầu. Vui lòng thử lại sau.",
      },
    },
  }),
);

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
    allowedHeaders: ["Authorization", "Content-Type", "X-Request-Id"],
    exposedHeaders: ["X-Request-Id", "RateLimit"],
    maxAge: 600,
  }),
);

app.use(cookieParser());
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
apiRouter.use("/service-requests", serviceRequestRouter);
apiRouter.use("/catalog", catalogRouter);
apiRouter.use("/admin/catalog", adminCatalogRouter);
apiRouter.use("/admin/dashboard", adminDashboardRouter);
apiRouter.use("/admin/users", adminUserRouter);
apiRouter.use("/admin/requests", adminRequestRouter);
apiRouter.use("/skills", skillsRouter);
apiRouter.use("/technicians", technicianRouter);
apiRouter.use("/admin/technicians", adminTechnicianRouter);
apiRouter.use("/service-requests/:id/matches", matchingRouter);
apiRouter.use("/admin/matching-configs", adminMatchingRouter);
apiRouter.use("/service-requests/:id/bookings", serviceRequestBookingRouter);
apiRouter.use("/bookings", bookingRouter);
apiRouter.use("/service-requests/:id/quotations", serviceRequestQuotationRouter);
apiRouter.use("/quotations", quotationRouter);
apiRouter.use("/service-requests/:id/completion", completionRouter);
apiRouter.use("/service-requests/:id/reviews", reviewRouter);

app.use(env.API_PREFIX, apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);
