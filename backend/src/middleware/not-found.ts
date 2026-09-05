import type { RequestHandler } from "express";

import { AppError } from "../shared/errors/app-error.js";

export const notFoundHandler: RequestHandler = (
  request,
  _response,
  next,
) => {
  next(
    new AppError(
      404,
      "ROUTE_NOT_FOUND",
      `Không tìm thấy endpoint ${request.method} ${request.originalUrl}`,
    ),
  );
};