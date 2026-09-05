import cors from "cors";
import express from "express";
import helmet from "helmet";

import { prisma } from "./config/database.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";

export const app = express();

app.disable("x-powered-by");

app.use(helmet());

app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/api/v1/health", (_request, response) => {
  response.status(200).json({
    success: true,
    message: "Home Repair API is running",
    data: {
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    },
  });
});

app.get("/api/v1/health/database", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    response.status(200).json({
      success: true,
      message: "Database connection is healthy",
      data: {
        database: "dich_vu_sua_chua",
        status: "connected",
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    response.status(503).json({
      success: false,
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Không thể kết nối tới cơ sở dữ liệu",
      },
    });
  }
});

app.use(notFoundHandler);
app.use(errorHandler);