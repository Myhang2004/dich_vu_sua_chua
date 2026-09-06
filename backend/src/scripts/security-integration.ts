import jwt from "jsonwebtoken";

// Cô lập test nghiệp vụ lockout/rotation khỏi bộ đếm rate-limit theo IP.
// Rate limiter được kiểm tra riêng trong security-smoke.
process.env.AUTH_RATE_LIMIT_MAX = "100";
const { app } = await import("../app.js");
const { prisma } = await import("../config/database.js");
const { env } = await import("../config/env.js");

interface Result { name: string; passed: boolean; detail: string }
const results: Result[] = [];
const createdUserIds: bigint[] = [];

function check(name: string, passed: boolean, detail: string): void {
  results.push({ name, passed, detail });
}

async function body(response: Response): Promise<any> {
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

function cookieFrom(response: Response): string {
  return (response.headers.get("set-cookie") ?? "").split(";", 1)[0] ?? "";
}

const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Không thể mở test server");
const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;
const origin = env.CORS_ORIGINS[0] ?? "http://localhost:5173";

async function register(label: string) {
  const email = `security-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const response = await fetch(`${base}/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      fullName: "Security Integration Test",
      email,
      password: "Correct-Horse-2026",
      passwordConfirmation: "Correct-Horse-2026",
      role: "ADMIN",
      status: "ACTIVE",
      tokenVersion: 999,
    }),
  });
  const json = await body(response);
  if (json?.data?.user?.id) createdUserIds.push(BigInt(json.data.user.id));
  return { email, response, json, cookie: cookieFrom(response) };
}

try {
  const first = await register("flow");
  const setCookie = first.response.headers.get("set-cookie") ?? "";
  check("Register hợp lệ", first.response.status === 201, `HTTP ${first.response.status}`);
  check("Chặn mass assignment đặc quyền", first.json?.data?.user?.role === "CUSTOMER", `role=${first.json?.data?.user?.role}`);
  check("Không trả refresh token trong JSON", !first.json?.data?.refreshToken, "refresh token chỉ ở cookie");
  check("Cookie HttpOnly + SameSite=Strict", /HttpOnly/i.test(setCookie) && /SameSite=Strict/i.test(setCookie), "cookie flags");

  const me = await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${first.json.data.accessToken}` } });
  check("Access token truy cập /me", me.status === 200, `HTTP ${me.status}`);
  const unauthenticated = await fetch(`${base}/auth/me`);
  check("Thiếu token bị từ chối", unauthenticated.status === 401, `HTTP ${unauthenticated.status}`);
  const malformed = await fetch(`${base}/auth/me`, { headers: { authorization: "Bearer malformed.token.value" } });
  check("JWT sai định dạng bị từ chối", malformed.status === 401, `HTTP ${malformed.status}`);

  const csrf = await fetch(`${base}/auth/refresh`, { method: "POST", headers: { cookie: first.cookie, origin: "https://evil.invalid" } });
  check("CSRF Origin giả bị từ chối", csrf.status === 403, `HTTP ${csrf.status}`);
  const refreshed = await fetch(`${base}/auth/refresh`, { method: "POST", headers: { cookie: first.cookie, origin } });
  const refreshedJson = await body(refreshed);
  const rotatedCookie = cookieFrom(refreshed);
  check("Refresh hợp lệ", refreshed.status === 200 && rotatedCookie !== first.cookie, `HTTP ${refreshed.status}; rotated=${rotatedCookie !== first.cookie}`);
  const reused = await fetch(`${base}/auth/refresh`, { method: "POST", headers: { cookie: first.cookie, origin } });
  check("Phát hiện refresh token reuse", reused.status === 401, `HTTP ${reused.status}`);
  const familyAccess = await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${refreshedJson.data.accessToken}` } });
  check("Reuse vô hiệu hóa access token của family", familyAccess.status === 401, `HTTP ${familyAccess.status}`);

  const invalidLogin = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: first.email, password: "wrong-password" }) });
  const invalidBody = await body(invalidLogin);
  const missingLogin = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `missing-${Date.now()}@example.com`, password: "wrong-password" }) });
  const missingBody = await body(missingLogin);
  check("Login không làm lộ tài khoản tồn tại", invalidLogin.status === 401 && missingLogin.status === 401 && invalidBody?.error?.code === missingBody?.error?.code && invalidBody?.error?.message === missingBody?.error?.message, "cùng status/code/message");

  const lock = await register("lock");
  for (let i = 0; i < env.ACCOUNT_LOCK_MAX_ATTEMPTS; i += 1) {
    await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: lock.email, password: "wrong-password" }) });
  }
  const lockedCorrect = await fetch(`${base}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: lock.email, password: "Correct-Horse-2026" }) });
  check("Khóa tài khoản sau brute force", lockedCorrect.status === 401, `HTTP ${lockedCorrect.status}`);

  const logoutUser = await register("logout");
  const logout = await fetch(`${base}/auth/logout`, { method: "POST", headers: { cookie: logoutUser.cookie, origin } });
  const afterLogout = await fetch(`${base}/auth/refresh`, { method: "POST", headers: { cookie: logoutUser.cookie, origin } });
  check("Logout thu hồi refresh token", logout.status === 204 && afterLogout.status === 401, `logout=${logout.status}; refresh=${afterLogout.status}`);

  const concurrent = await register("concurrent");
  const concurrentResponses = await Promise.all([
    fetch(`${base}/auth/refresh`, { method: "POST", headers: { cookie: concurrent.cookie, origin } }),
    fetch(`${base}/auth/refresh`, { method: "POST", headers: { cookie: concurrent.cookie, origin } }),
  ]);
  const statuses = concurrentResponses.map((item) => item.status).sort();
  check("Concurrent refresh không cấp hai phiên", statuses.filter((status) => status === 200).length <= 1 && statuses.every((status) => status === 200 || status === 401), `HTTP ${statuses.join(",")}`);

  const targetUser = await prisma.user.findUniqueOrThrow({ where: { email: lock.email } });
  const baseClaims = { role: "CUSTOMER", tokenVersion: targetUser.tokenVersion, type: "access" };
  const sign = (claims: object, options: jwt.SignOptions = {}) => jwt.sign(claims, env.JWT_ACCESS_SECRET, { algorithm: "HS256", subject: targetUser.id.toString(), jwtid: crypto.randomUUID(), issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, expiresIn: "5m", ...options });
  const wrongIssuer = sign(baseClaims, { issuer: "wrong-issuer" });
  const wrongAudience = sign(baseClaims, { audience: "wrong-audience" });
  const expired = sign(baseClaims, { expiresIn: -1 });
  const wrongType = sign({ ...baseClaims, type: "refresh" });
  for (const [name, token] of [["issuer", wrongIssuer], ["audience", wrongAudience], ["hết hạn", expired], ["token type", wrongType]] as const) {
    const response = await fetch(`${base}/auth/me`, { headers: { authorization: `Bearer ${token}` } });
    check(`JWT ${name} sai bị từ chối`, response.status === 401, `HTTP ${response.status}`);
  }
} finally {
  if (createdUserIds.length > 0) {
    await prisma.$transaction([
      prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } }),
      prisma.securityAuditLog.deleteMany({ where: { userId: { in: createdUserIds } } }),
      prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }),
    ]);
  }
  await prisma.$disconnect();
  server.close();
}

const failed = results.filter((result) => !result.passed);
console.log(JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
if (failed.length > 0) process.exitCode = 1;
