import { app } from "./app.js";
import { verifyMainVettingReady } from './modules/technician/technician-vetting.runtime.js';
import { prisma } from "./config/database.js";
import { env } from "./config/env.js";
import {startAssignmentWorker,stopAssignmentWorker} from './modules/assignment/assignment.worker.js';
import {assertPaymentDatabaseReady} from './modules/payment/payment-readiness.js';
import {paypalWebhookEnabled} from './modules/payment/paypal-webhook-policy.js';
import {sandboxPaymentTarget} from './modules/payment/sandbox-payment-policy.js';
import {assertOtpDatabaseReady} from './modules/auth/otp-readiness.js';

// No automatic migration or schema writes. Main OTP stays OFF by default.
try { await assertOtpDatabaseReady(prisma, env); } catch (error) {
  console.error('Chưa thể khởi động OTP cho bản chính', { code: error instanceof Error && /^OTP_[A-Z_]+$/.test(error.message) ? error.message : 'OTP_STARTUP_CHECK_FAILED' });
  await prisma.$disconnect(); process.exit(1);
}

// No automatic migration. Feature OFF does not touch the new payment tables.
try{await assertPaymentDatabaseReady(prisma,env);}catch(error){
  console.error('Chưa thể khởi động với cấu hình thanh toán đã bật',{code:typeof error==='object'&&error!==null&&'code' in error?String(error.code):'PAYMENT_STARTUP_CHECK_FAILED'});
  await prisma.$disconnect();process.exit(1);
}

try { await verifyMainVettingReady(); } catch {
  console.error('VETTING_MAIN_STARTUP_CHECK_FAILED');
  await prisma.$disconnect(); process.exit(1);
}
const server = app.listen(env.PORT, env.APP_HOST, () => {
  startAssignmentWorker();
  console.log("Home Repair API đã khởi động", {
    port: env.PORT,
    environment: env.NODE_ENV,
  });
  console.log('PayPal webhook configuration', {
    enabled: paypalWebhookEnabled(env),
    target: sandboxPaymentTarget(env.DATABASE_URL, env.NODE_ENV, env.PAYMENT_MAIN_SANDBOX_ENABLED),
    foundation: env.PAYMENT_FOUNDATION_ENABLED,
    paypal: env.PAYPAL_SANDBOX_ENABLED,
    mainPayment: env.PAYMENT_MAIN_SANDBOX_ENABLED,
    webhook: env.PAYPAL_WEBHOOK_ENABLED,
    mainWebhook: env.PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED,
    webhookIdConfigured: Boolean(env.PAYPAL_SANDBOX_WEBHOOK_ID),
  });
});

server.requestTimeout = env.SERVER_REQUEST_TIMEOUT_MS;
server.headersTimeout = env.SERVER_HEADERS_TIMEOUT_MS;
server.keepAliveTimeout = env.SERVER_KEEP_ALIVE_TIMEOUT_MS;

let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  console.log(`Đã nhận ${signal}. Đang đóng server...`);

  server.close(async (serverError) => {
    try {
      await stopAssignmentWorker();
      await prisma.$disconnect();

      if (serverError) {
        console.error("Không thể đóng HTTP server:", serverError);
        process.exit(1);
      }

      console.log("HTTP server và database connection đã đóng.");
      process.exit(0);
    } catch (databaseError) {
      console.error(
        "Không thể đóng database connection:",
        databaseError,
      );

      process.exit(1);
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
