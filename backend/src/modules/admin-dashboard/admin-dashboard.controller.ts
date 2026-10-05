import type { RequestHandler } from "express";
import { getAdminDashboard } from "./admin-dashboard.service.js";
export const getAdminDashboardController: RequestHandler = async (_request, response) => {
  response.status(200).json({ success: true, data: await getAdminDashboard() });
};
