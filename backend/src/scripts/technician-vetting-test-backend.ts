// Manual UI test: only the previously verified vetting clone. Never imports app/server.
import fs from 'node:fs';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client.js';
import { TechnicianVettingService } from '../modules/technician/technician-vetting.service.js';
import { createTechnicianVettingRouter } from '../modules/technician/technician-vetting.routes.js';

const database='fixlink_vetting_restore_1796462100369_e8e8a42d6e';
let verifyDb:PrismaClient|undefined;
try {
  const chunks:Buffer[]=[];let size=0;
  for await(const chunk of process.stdin){const b=Buffer.from(chunk);chunks.push(b);size+=b.length;assert.ok(size<=8192)}
  const bytes=Buffer.concat(chunks);
  let password:string;
  try{const input=JSON.parse(bytes.toString('utf8'));assert.ok(typeof input.password==='string'&&input.password);password=input.password;input.password=''}
  finally{bytes.fill(0);chunks.forEach(b=>b.fill(0))}
  await new Promise<void>((resolve,reject)=>{const probe=net.createServer();probe.once('error',()=>reject(Error('PORT_3001_BUSY')));probe.listen(3001,'127.0.0.1',()=>probe.close(()=>resolve()))});
  const passed=JSON.parse(fs.readFileSync('D:/DATN/.cache/technician-vetting/integration/1796467484631_560e12c26e/result.json','utf8'));
  assert.ok(passed.success&&passed.target===database&&passed.tests.length===10&&passed.oldRowsAndSchemaUnchanged);
  verifyDb=new PrismaClient({adapter:new PrismaMariaDb({host:'127.0.0.1',port:3308,user:'root',password,database,connectionLimit:1,minimumIdle:0}),log:[],errorFormat:'minimal'});
  const config={enabled:true,databaseUrl:`mysql://root:${encodeURIComponent(password)}@127.0.0.1:3308/${database}`,host:'127.0.0.1',port:3001};
  const verifier=new TechnicianVettingService(verifyDb,config);await verifier.verifyReady();
  await verifyDb.$disconnect();verifyDb=undefined;
  const noEnv='D:/DATN/.cache/technician-vetting/no-env';assert.ok(!fs.existsSync(noEnv));
  // Remove inherited provider credentials; this process has no .env or external service configuration.
  for(const key of Object.keys(process.env))if(/^(SMTP_|GOOGLE_|GEMINI_|INCIDENT_AI_|PAYPAL_|PAYMENT_|PASSWORD_RESET_|VOUCHER_|INSPECTION_BANK_)/.test(key))delete process.env[key];
  Object.assign(process.env,{DOTENV_CONFIG_PATH:noEnv,DOTENV_CONFIG_QUIET:'true',NODE_ENV:'test',
    APP_HOST:'127.0.0.1',PORT:'3001',DATABASE_URL:config.databaseUrl,DATABASE_CONNECTION_LIMIT:'3',
    JWT_ACCESS_SECRET:randomBytes(48).toString('hex'),JWT_REFRESH_SECRET:randomBytes(48).toString('hex'),
    JWT_ISSUER:'fixlink-vetting-ui-test',JWT_AUDIENCE:'fixlink-vetting-ui-test',AUTH_COOKIE_NAME:'vetting_test_refresh',
    CORS_ORIGINS:'http://127.0.0.1:5174',WEB_APP_URL:'http://127.0.0.1:5174',DISABLE_EMAIL:'true',
    PAYMENT_FOUNDATION_ENABLED:'false',PAYPAL_SANDBOX_ENABLED:'false',GOOGLE_AUTH_TEST_ENABLED:'false',
    INCIDENT_AI_ENABLED:'false',INCIDENT_AI_PERSISTENCE_ENABLED:'false',AUTH_RATE_LIMIT_MAX:'50'});
  password='';
  const {prisma}=await import('../config/database.js');
  const service=new TechnicianVettingService(prisma,config);await service.verifyReady();
  const {authenticate,requireRole}=await import('../middleware/authenticate.js');
  const {validateBody,validateQuery}=await import('../middleware/validate-request.js');
  const schema=await import('../modules/auth/auth.schema.js');
  const auth=await import('../modules/auth/auth.controller.js');
  const tech=await import('../modules/technician/technician.controller.js');
  const {adminListTechniciansQuerySchema}=await import('../modules/technician/technician.schema.js');
  const {authRateLimiter}=await import('../middleware/auth-rate-limit.js');
  const {verifyCookieRequestOrigin}=await import('../middleware/csrf-origin.js');
  const {errorHandler}=await import('../middleware/error-handler.js');
  const app=express();
  app.use(helmet(),cors({origin:'http://127.0.0.1:5174',credentials:true}),cookieParser(),express.json({limit:'30kb'}));
  app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next()});
  app.post('/api/v1/auth/login',authRateLimiter,validateBody(schema.loginSchema),auth.loginController);
  app.post('/api/v1/auth/register/technician',authRateLimiter,validateBody(schema.registerTechnicianSchema),auth.registerTechnicianController);
  app.post('/api/v1/auth/refresh',authRateLimiter,verifyCookieRequestOrigin,auth.refreshController);
  app.post('/api/v1/auth/logout',authRateLimiter,verifyCookieRequestOrigin,auth.logoutController);
  app.get('/api/v1/auth/me',authenticate,auth.meController);
  app.get('/api/v1/skills',tech.listSkillsController);
  app.get('/api/v1/admin/technicians',authenticate,requireRole('ADMIN'),validateQuery(adminListTechniciansQuerySchema),tech.listTechniciansForAdminController);
  app.use('/api/v1/technician-vetting',createTechnicianVettingRouter({enabled:true,authenticate,getService:()=>service}));
  app.use((_req,res)=>{res.status(404).json({success:false,error:{code:'TEST_ROUTE_NOT_AVAILABLE',message:'Bản thử này chỉ hỗ trợ đăng nhập, đăng ký KTV và xét duyệt hồ sơ.'}})});
  app.use(errorHandler);
  const server=app.listen(3001,'127.0.0.1');
  await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject)});
  console.log('VETTING TEST backend ready: http://127.0.0.1:3001 | frontend http://127.0.0.1:5174');
  console.log(`ONLY ${database}:3308 | no migration | main/source test unchanged | email/providers/workers OFF`);
  let closing=false;
  const close=()=>{if(closing)return;closing=true;server.close(()=>{void prisma.$disconnect().finally(()=>process.exit(0))})};
  process.on('SIGINT',close);process.on('SIGTERM',close);
}catch(error){
  await verifyDb?.$disconnect().catch(()=>undefined);
  console.error('STOPPED. Vetting test backend not started; do not reset or migrate.',{code:error instanceof Error&&['PORT_3001_BUSY'].includes(error.message)?error.message:'VETTING_TEST_START_FAILED'});
  process.exitCode=1;
}
