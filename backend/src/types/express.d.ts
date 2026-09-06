import type { AuthRole } from "../shared/security/token.js";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        role: AuthRole;
        tokenVersion: number;
        jti: string;
      };
    }
  }
}

export {};
