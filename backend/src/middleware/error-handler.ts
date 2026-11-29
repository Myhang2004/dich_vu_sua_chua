import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";

import { AppError } from "../shared/errors/app-error.js";

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  _next,
) => {
  const httpError = error as {
    status?: number;
    type?: string;
  };

  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === "LIMIT_FILE_SIZE";
    response.status(422).json({
      success: false,
      error: {
        code: tooLarge ? "IMAGE_TOO_LARGE" : "IMAGE_UPLOAD_LIMIT",
        message: tooLarge ? "Mỗi ảnh không được vượt quá 5 MB" : "Mỗi yêu cầu được tải lên tối đa 5 ảnh",
        requestId: response.locals.requestId,
      },
    });
    return;
  }

  if (httpError.status === 413 || httpError.type === "entity.too.large") {
    response.status(413).json({
      success: false,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Dữ liệu gửi lên vượt quá giới hạn cho phép",
        requestId: response.locals.requestId,
      },
    });

    return;
  }

  if (error instanceof SyntaxError && httpError.status === 400) {
    response.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Nội dung JSON không hợp lệ",
        requestId: response.locals.requestId,
      },
    });

    return;
  }

  if (error instanceof AppError) {
    const safeDetails =
      error.statusCode < 500 && error.details !== undefined
        ? { details: error.details }
        : {};

    response.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        ...safeDetails,
        requestId: response.locals.requestId,
      },
    });

    return;
  }

  if (error instanceof ZodError) {
    response.status(422).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Dữ liệu không hợp lệ",
        details: error.issues,
        requestId: response.locals.requestId,
      },
    });

    return;
  }

  console.error("Unhandled request error", {
    requestId: response.locals.requestId,
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorCode:
      typeof error === "object" && error !== null && "code" in error
        ? String(error.code)
        : undefined,
  });

  response.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Đã xảy ra lỗi trong hệ thống",
      requestId: response.locals.requestId,
    },
  });
};
