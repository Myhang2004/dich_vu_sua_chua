import "dotenv/config";
import { z } from "zod";

const booleanFromString = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const durationSchema = z
  .string()
  .regex(/^\d+[smhd]$/, "Thời hạn phải có dạng 15m, 1h hoặc 7d");

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    APP_HOST: z.string().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    API_PREFIX: z.string().regex(/^\/[a-zA-Z0-9/_-]*$/).default("/api/v1"),
    CORS_ORIGINS: z
      .string()
      .default("http://localhost:5173")
      .transform((value) => value.split(",").map((origin) => origin.trim()))
      .pipe(z.array(z.string().url()).min(1)),
    TRUST_PROXY: booleanFromString.default(false),
    REQUEST_BODY_LIMIT: z.string().regex(/^\d+(kb|mb)$/i).default("100kb"),
    SERVER_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30000),
    SERVER_HEADERS_TIMEOUT_MS: z.coerce.number().int().min(1000).default(35000),
    SERVER_KEEP_ALIVE_TIMEOUT_MS: z.coerce.number().int().min(1000).default(5000),

    DATABASE_URL: z
      .string()
      .min(1, "DATABASE_URL không được để trống")
      .refine(
        (value) => value.startsWith("mysql://"),
        "DATABASE_URL phải bắt đầu bằng mysql://",
      ),
    DATABASE_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(20).default(5),

    JWT_ACCESS_SECRET: z.string().min(64),
    JWT_REFRESH_SECRET: z.string().min(64),
    JWT_ACCESS_EXPIRES_IN: durationSchema.default("15m"),
    JWT_ADMIN_ACCESS_EXPIRES_IN: durationSchema.default("5m"),
    JWT_REFRESH_EXPIRES_IN: durationSchema.default("7d"),
    JWT_ISSUER: z.string().min(3).default("home-repair-api"),
    JWT_AUDIENCE: z.string().min(3).default("home-repair-web"),

    AUTH_COOKIE_NAME: z.string().regex(/^[a-zA-Z0-9_-]+$/).default("refresh_token"),
    COOKIE_SECURE: booleanFromString.default(false),
    COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).default("strict"),

    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
    ACCOUNT_LOCK_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
    ACCOUNT_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900000),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(200),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    BOOKING_RESPONSE_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  })
  .superRefine((value, context) => {
    if (value.JWT_ACCESS_SECRET === value.JWT_REFRESH_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["JWT_REFRESH_SECRET"],
        message: "Access secret và refresh secret phải khác nhau",
      });
    }

    if (value.COOKIE_SAME_SITE === "none" && !value.COOKIE_SECURE) {
      context.addIssue({
        code: "custom",
        path: ["COOKIE_SECURE"],
        message: "SameSite=None bắt buộc Secure=true",
      });
    }

    if (value.NODE_ENV === "production") {
      if (!value.COOKIE_SECURE) {
        context.addIssue({
          code: "custom",
          path: ["COOKIE_SECURE"],
          message: "Production bắt buộc sử dụng Secure cookie",
        });
      }

      for (const origin of value.CORS_ORIGINS) {
        if (!origin.startsWith("https://")) {
          context.addIssue({
            code: "custom",
            path: ["CORS_ORIGINS"],
            message: "Production chỉ chấp nhận HTTPS origin",
          });
        }
      }
    }
  });

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Cấu hình môi trường không hợp lệ", parsedEnv.error.issues);

  process.exit(1);
}

export const env = parsedEnv.data;
