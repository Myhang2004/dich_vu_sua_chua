import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/authenticate.js";
import { getAdminDashboardController } from "./admin-dashboard.controller.js";
export const adminDashboardRouter = Router();
adminDashboardRouter.use(authenticate, requireRole("ADMIN"));
adminDashboardRouter.get("/", getAdminDashboardController);
