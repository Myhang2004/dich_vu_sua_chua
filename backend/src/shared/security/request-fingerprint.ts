import { createHash } from "node:crypto";

export function hashUserAgent(userAgent?: string): string | null {
  if (!userAgent) {
    return null;
  }

  return createHash("sha256").update(userAgent, "utf8").digest("hex");
}
