import "dotenv/config";
import { z } from "zod";
import {assertSandboxPolicy} from '../modules/payment/sandbox-payment-policy.js';
import { assertOtpPolicy } from '../modules/auth/otp-test-policy.js';
import { assertGoogleTestConfig } from '../modules/auth/google-auth-policy.js';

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
    TECHNICIAN_VETTING_MAIN_ENABLED: booleanFromString.default(false),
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
    READ_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(1200),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    BOOKING_RESPONSE_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    TECHNICIAN_TRAVEL_EARLY_MINUTES: z.coerce.number().int().min(0).max(1440).default(60),
    GEOCODER_URL: z.string().url().default('https://photon.komoot.io'),
    WEB_APP_URL: z.string().url().default("http://localhost:5173"),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).optional(),
    SMTP_SECURE: booleanFromString.optional(),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    MAIL_FROM: z.string().min(1).optional(),
    DISABLE_EMAIL: booleanFromString.default(false),
    PASSWORD_RESET_OTP_TEST_ENABLED: booleanFromString.default(false),
    // Separate local-main opt-in. Keep OFF until the reviewed OTP migration is applied.
    PASSWORD_RESET_OTP_MAIN_ENABLED: booleanFromString.default(false),
    GOOGLE_AUTH_TEST_ENABLED: booleanFromString.default(false),
    GOOGLE_AUTH_MAIN_ENABLED: booleanFromString.default(false),
    GOOGLE_AUTH_CLIENT_ID: z.string().trim().default(''),
    // Sandbox only. Live payments require a separate integration and configuration.
    PAYPAL_MODE: z.literal('sandbox').default('sandbox'),
    // Enable only AFTER the additive payment migration has been reviewed/applied.
    PAYMENT_FOUNDATION_ENABLED: booleanFromString.default(false),
    // Explicit opt-in for the local MAIN DB, only after reviewed migrations.
    PAYMENT_MAIN_SANDBOX_ENABLED: booleanFromString.default(false),
    PAYPAL_CLIENT_ID: z.string().trim().default(''),
    PAYPAL_CLIENT_SECRET: z.string().trim().default(''),
    PAYPAL_SANDBOX_ENABLED: booleanFromString.default(false),
    VOUCHER_REWARDS_ENABLED: booleanFromString.default(false),
    PAYPAL_SANDBOX_MERCHANT_ID: z.string().trim().default(''),
    PAYPAL_WEBHOOK_ENABLED: booleanFromString.default(false),
    PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED: booleanFromString.default(false),
    PAYPAL_SANDBOX_WEBHOOK_ID: z.string().trim().default(''),
    INCIDENT_AI_ENABLED: booleanFromString.default(false),
    INCIDENT_AI_PERSISTENCE_ENABLED: booleanFromString.default(false),
    INCIDENT_AI_MAIN_ENABLED: booleanFromString.default(false),
    INCIDENT_AI_MAIN_DATADIR: z.string().trim().max(1024).default(''),
    GEMINI_FREE_TIER_CONFIRMED: booleanFromString.default(false),
    GEMINI_API_KEY: z.string().trim().max(1024).default(''),
    INCIDENT_AI_USER_DAILY_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
    INCIDENT_AI_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(100),
    // Receiver details are server configuration; each issued transfer keeps a snapshot.
    INSPECTION_BANK_ENABLED: booleanFromString.default(false),
    INSPECTION_BANK_BIN: z.string().regex(/^\d{6}$/).default('970448'),
    INSPECTION_BANK_NAME: z.string().default('Liobank (OCB)'),
    INSPECTION_BANK_ACCOUNT: z.string().regex(/^\d{6,30}$/).optional(),
    INSPECTION_BANK_HOLDER: z.string().trim().min(2).max(150).optional(),
  })
  .superRefine((value, context) => {
    try {
      if (value.GOOGLE_AUTH_TEST_ENABLED && value.GOOGLE_AUTH_MAIN_ENABLED) throw Error('GOOGLE_MODES_CONFLICT');
      assertGoogleTestConfig({ enabled: value.GOOGLE_AUTH_TEST_ENABLED || value.GOOGLE_AUTH_MAIN_ENABLED,
        mainEnabled: value.GOOGLE_AUTH_MAIN_ENABLED, clientId: value.GOOGLE_AUTH_CLIENT_ID,
        nodeEnv: value.NODE_ENV, host: value.APP_HOST, port: value.PORT,
        databaseUrl: value.DATABASE_URL, frontendOrigin: value.WEB_APP_URL });
    } catch {
      context.addIssue({ code: 'custom', path: ['GOOGLE_AUTH_MAIN_ENABLED'], message: 'Google cần bật riêng bản test 3001/3308/5174 hoặc bản chính nội bộ 3000/3306/5173; không bật đồng thời hai chế độ.' });
    }
    try { assertOtpPolicy(value); } catch {
      context.addIssue({ code: 'custom', path: ['PASSWORD_RESET_OTP_MAIN_ENABLED'], message: 'Cấu hình OTP không hợp lệ: chỉ bật riêng bản test 3001/3308 hoặc bản chính nội bộ 3000/3306 đã được xác nhận.' });
    }
    try{assertSandboxPolicy(value);}catch{context.addIssue({code:'custom',path:['PAYMENT_MAIN_SANDBOX_ENABLED'],message:'Cấu hình Sandbox không hợp lệ: cần nền tảng thanh toán, đúng database nội bộ và xác nhận riêng cho database chính.'});}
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

    const smtpValues = [value.SMTP_HOST, value.SMTP_PORT, value.SMTP_USER, value.SMTP_PASSWORD, value.MAIL_FROM];
    if (smtpValues.some(Boolean) && !smtpValues.every(Boolean)) {
      context.addIssue({ code: "custom", path: ["SMTP_HOST"], message: "Phải cấu hình đầy đủ SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD và MAIL_FROM" });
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
