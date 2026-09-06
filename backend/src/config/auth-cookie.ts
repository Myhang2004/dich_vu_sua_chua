import type { CookieOptions } from "express";

import { env } from "./env.js";

function durationToMilliseconds(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);

  if (!match) {
    throw new Error("Cấu hình thời hạn cookie không hợp lệ");
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = {
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  }[unit as "s" | "m" | "h" | "d"];

  return amount * multiplier;
}

export const refreshTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
  path: `${env.API_PREFIX}/auth`,
  maxAge: durationToMilliseconds(env.JWT_REFRESH_EXPIRES_IN),
};

export const clearRefreshTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAME_SITE,
  path: `${env.API_PREFIX}/auth`,
};
