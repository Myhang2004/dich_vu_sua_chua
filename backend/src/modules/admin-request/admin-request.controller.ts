import type { RequestHandler } from "express";
import type { AdminRequestListQuery } from "./admin-request.schema.js";
import { getRequestForAdmin,listRequestsForAdmin } from "./admin-request.service.js";
export const listAdminRequestsController:RequestHandler=async(_request,response)=>response.json({success:true,data:await listRequestsForAdmin(response.locals.validatedQuery as AdminRequestListQuery)});
export const getAdminRequestController:RequestHandler=async(request,response)=>response.json({success:true,data:await getRequestForAdmin(request.params.id as string)});
