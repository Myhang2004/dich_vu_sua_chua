import { app } from "./app.js";
import { prisma } from "./config/database.js";
import { env } from "./config/env.js";

const server = app.listen(env.PORT, env.APP_HOST, () => {
  console.log("Home Repair API đã khởi động", {
    port: env.PORT,
    environment: env.NODE_ENV,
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
