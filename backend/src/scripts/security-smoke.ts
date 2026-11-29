import jwt, { type JwtPayload } from "jsonwebtoken";

import { env } from "../config/env.js";
import { hashPassword, verifyPassword } from "../shared/security/password.js";
import {
  createAccessToken,
  createRefreshToken,
  hashToken,
  verifyAccessToken,
} from "../shared/security/token.js";

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

const baseUrl = process.env.SECURITY_TEST_BASE_URL;

if (!baseUrl) {
  throw new Error("SECURITY_TEST_BASE_URL is required");
}

const results: TestResult[] = [];

function record(name: string, passed: boolean, detail: string): void {
  results.push({ name, passed, detail });
}

const healthResponse = await fetch(`${baseUrl}${env.API_PREFIX}/health`);
const healthBody = await healthResponse.text();
const requestId = healthResponse.headers.get("x-request-id");

record("Health response is minimal", healthBody === '{"success":true,"data":{"status":"ok"}}', healthBody);
record("X-Powered-By is hidden", !healthResponse.headers.has("x-powered-by"), "header absent");
record("Request ID is returned", Boolean(requestId && /^[0-9a-f-]{36}$/i.test(requestId)), "UUID response header");
record("Content-Type sniffing is disabled", healthResponse.headers.get("x-content-type-options") === "nosniff", "nosniff");
record("Framing is restricted", Boolean(healthResponse.headers.get("x-frame-options") || healthResponse.headers.get("content-security-policy")?.includes("frame-ancestors")), "anti-clickjacking header");

const allowedOrigin = env.CORS_ORIGINS[0];
if (!allowedOrigin) {
  throw new Error("CORS_ORIGINS must contain at least one origin");
}

const allowedCorsResponse = await fetch(`${baseUrl}${env.API_PREFIX}/health`, {
  headers: { Origin: allowedOrigin },
});
record("Allowed CORS origin is accepted", allowedCorsResponse.headers.get("access-control-allow-origin") === allowedOrigin, "allowlist match");

const blockedCorsResponse = await fetch(`${baseUrl}${env.API_PREFIX}/health`, {
  headers: { Origin: "https://untrusted.invalid" },
});
record("Unknown CORS origin is not authorized", !blockedCorsResponse.headers.has("access-control-allow-origin"), "no allow-origin header");

const sensitiveProbe = "private-system-location";
const missingResponse = await fetch(`${baseUrl}/${sensitiveProbe}`);
const missingBody = await missingResponse.text();
record("404 does not reflect requested path", missingResponse.status === 404 && !missingBody.includes(sensitiveProbe), "generic not-found response");

const invalidJsonResponse = await fetch(`${baseUrl}${env.API_PREFIX}/invalid-json-test`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: "{",
});
record("Malformed JSON is handled safely", invalidJsonResponse.status === 400 && (await invalidJsonResponse.text()).includes("INVALID_JSON"), "HTTP 400");

const oversizedResponse = await fetch(`${baseUrl}${env.API_PREFIX}/oversized-test`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ value: "a".repeat(150 * 1024) }),
});
record("Oversized JSON is rejected", oversizedResponse.status === 413 && (await oversizedResponse.text()).includes("PAYLOAD_TOO_LARGE"), "HTTP 413");

let rateLimited = false;
for (let index = 0; index < env.READ_RATE_LIMIT_MAX + 2; index += 1) {
  const response = await fetch(`${baseUrl}${env.API_PREFIX}/health`);
  if (response.status === 429) {
    rateLimited = true;
    break;
  }
}
record("Global rate limit is enforced", rateLimited, "HTTP 429 observed");

const customerInput = {
  userId: "1001",
  role: "CUSTOMER" as const,
  tokenVersion: 0,
};
const accessToken = createAccessToken(customerInput);
const refreshToken = createRefreshToken(customerInput);
const verifiedAccess = verifyAccessToken(accessToken);
record("Valid access token verifies", verifiedAccess.sub === customerInput.userId && verifiedAccess.type === "access", "claims validated");

let refreshRejectedAsAccess = false;
try {
  verifyAccessToken(refreshToken);
} catch {
  refreshRejectedAsAccess = true;
}
record("Refresh token cannot be used as access token", refreshRejectedAsAccess, "token type confusion blocked");

let tamperedRejected = false;
try {
  verifyAccessToken(`${accessToken.slice(0, -1)}x`);
} catch {
  tamperedRejected = true;
}
record("Tampered JWT is rejected", tamperedRejected, "signature validation failed safely");
record("Stored refresh-token hash has fixed length", hashToken(refreshToken).length === 64, "SHA-256 hex length 64");

const adminToken = createAccessToken({
  userId: "1",
  role: "ADMIN",
  tokenVersion: 0,
});
const adminClaims = jwt.decode(adminToken) as JwtPayload;
const adminLifetime = Number(adminClaims.exp) - Number(adminClaims.iat);
record("Admin access token is short-lived", adminLifetime > 0 && adminLifetime <= 300, `${adminLifetime} seconds`);

const password = "Correct-Horse-2026";
const firstHash = await hashPassword(password);
const secondHash = await hashPassword(password);
record("bcrypt verifies the correct password", await verifyPassword(password, firstHash), "verification true");
record("bcrypt rejects an incorrect password", !(await verifyPassword("Incorrect-Horse-2026", firstHash)), "verification false");
record("bcrypt uses a unique salt", firstHash !== secondHash, "hashes differ");

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));

if (failed.length > 0) {
  process.exitCode = 1;
}
