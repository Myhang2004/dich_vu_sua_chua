import { Router } from "express";

import { authRateLimiter } from "../../middleware/auth-rate-limit.js";
import { authenticate } from "../../middleware/authenticate.js";
import { verifyCookieRequestOrigin } from "../../middleware/csrf-origin.js";
import { validateBody } from "../../middleware/validate-request.js";
import {
  loginController,
  logoutController,
  meController,
  refreshController,
  registerCustomerController,
  registerTechnicianController,
} from "./auth.controller.js";
import { loginSchema, registerCustomerSchema, registerTechnicianSchema } from "./auth.schema.js";

export const authRouter = Router();

authRouter.post("/register", authRateLimiter, validateBody(registerCustomerSchema), registerCustomerController);
authRouter.post("/register/technician", authRateLimiter, validateBody(registerTechnicianSchema), registerTechnicianController);
authRouter.post("/login", authRateLimiter, validateBody(loginSchema), loginController);
authRouter.post("/refresh", authRateLimiter, verifyCookieRequestOrigin, refreshController);
authRouter.post("/logout", authRateLimiter, verifyCookieRequestOrigin, logoutController);
authRouter.get("/me", authenticate, meController);
