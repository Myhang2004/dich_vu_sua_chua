import {rateLimit} from 'express-rate-limit';
import type {Request} from 'express';
import {env} from '../config/env.js';

const authPaths=new Set(['/auth/login','/auth/register','/auth/register/technician','/auth/refresh','/auth/logout'].map(path=>env.API_PREFIX+path));
const ownAuthLimit=(req:Request)=>req.method==='POST'&&authPaths.has(req.path);
const reads=(req:Request)=>req.method==='GET'||req.method==='HEAD';
const message={success:false,error:{code:'RATE_LIMIT_EXCEEDED',message:'Có quá nhiều yêu cầu. Vui lòng thử lại sau.'}};
// Reads include polling. Auth mutations use their existing, stricter auth limiter.
export const apiReadRateLimiter=rateLimit({windowMs:env.RATE_LIMIT_WINDOW_MS,limit:env.READ_RATE_LIMIT_MAX,standardHeaders:'draft-8',legacyHeaders:false,skip:req=>!reads(req),message});
export const apiWriteRateLimiter=rateLimit({windowMs:env.RATE_LIMIT_WINDOW_MS,limit:env.RATE_LIMIT_MAX,standardHeaders:'draft-8',legacyHeaders:false,skip:req=>reads(req)||req.method==='OPTIONS'||ownAuthLimit(req),message});
