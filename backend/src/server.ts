import { app } from "./app.js";
import { prisma } from "./config/database.js";
import { env } from "./config/env.js";

const server = app.listen(env.PORT, () => {
  console.log(
    `Home Repair API đang chạy tại http://localhost:${env.PORT}`,
  );

  console.log(
    `API health: http://localhost:${env.PORT}/api/v1/health`,
  );

  console.log(
    `Database health: http://localhost:${env.PORT}/api/v1/health/database`,
  );
});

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