// Key is provided through anonymous stdin by CurrentUser DPAPI helper.
// Main .env stays unchanged. Credentials arrive through secure stdin and child environment.
import fs from 'node:fs';
import crypto from 'node:crypto';
const root='D:/DATN';
let prisma:import('../generated/prisma/client.js').PrismaClient|undefined;
let stage='INPUT';
try{
 process.chdir(root+'/backend');
 let raw='';for await(const chunk of process.stdin){raw+=chunk;if(raw.length>10000)throw Error('INVALID_INPUT');}
 const input=JSON.parse(raw);raw='';
 if(input.freeTierConfirmed!==true||typeof input.apiKey!=='string'||!input.apiKey.trim())throw Error('FREE_TIER_KEY_REQUIRED');
 // dotenv/config loads the existing main configuration normally, without printing it.
 process.env.DOTENV_CONFIG_PATH=root+'/backend/.env';
 Object.assign(process.env,{INCIDENT_AI_ENABLED:'true',INCIDENT_AI_PERSISTENCE_ENABLED:'true',INCIDENT_AI_MAIN_ENABLED:'true',INCIDENT_AI_MAIN_DATADIR:'D:/FixLinkData/mariadb-main/data/',GEMINI_FREE_TIER_CONFIRMED:'true',GEMINI_API_KEY:input.apiKey});
 input.apiKey='';
 stage='LOAD_CONFIG';const {env}=await import('../config/env.js');
 if(env.PORT!==3000||env.NODE_ENV!=='development')throw Error('MAIN_BACKEND_CONFIGURATION_MISMATCH');
 const {assertIncidentPersistenceTarget}=await import('../modules/incident-ai/incident-ai.persistence-policy.js');
 const options={mainEnabled:env.INCIDENT_AI_MAIN_ENABLED,mainDataDirectory:env.INCIDENT_AI_MAIN_DATADIR};
 assertIncidentPersistenceTarget(env.DATABASE_URL,env.NODE_ENV,options);
 const url=new URL(env.DATABASE_URL);if(url.port!=='3306'||url.pathname!=='/dich_vu_sua_chua')throw Error('MAIN_DATABASE_REQUIRED');
 stage='LOAD_DATABASE';prisma=(await import('../config/database.js')).prisma;
 const {verifyIncidentStorageIdentity}=await import('../modules/incident-ai/incident-ai.store.js');
 stage='VERIFY_SQL_IDENTITY';await verifyIncidentStorageIdentity(prisma,options);
 const migration='20261124100000_incident_ai_storage';
 const checksum=crypto.createHash('sha256').update(fs.readFileSync(root+'/backend/prisma/migrations/'+migration+'/migration.sql')).digest('hex');
 stage='VERIFY_MIGRATION';const records=await prisma.$queryRaw<Array<{checksum:string;finished_at:Date|null;rolled_back_at:Date|null}>>`SELECT checksum,finished_at,rolled_back_at FROM _prisma_migrations WHERE migration_name=${migration}`;
 if(records.length!==1||!records[0]?.finished_at||records[0].rolled_back_at||records[0].checksum!==checksum)throw Error('AI_MIGRATION_NOT_VERIFIED');
 stage='READ_AI_TABLES';await prisma.incidentAiDailyUsage.count();await prisma.incidentAiAnalysis.count();
 const settings=await prisma.incidentAiSettings.findUnique({where:{id:1}});
 stage='VERIFY_OTP_READINESS';
 if(env.TECHNICIAN_VETTING_MAIN_ENABLED){
  stage='VERIFY_MAIN_VETTING_READINESS';
  const {verifyMainVettingReady}=await import('../modules/technician/technician-vetting.runtime.js');
  await verifyMainVettingReady();
  console.log('Main technician vetting verified: schema ready | private evidence | versioned review ON');
 }
 const {assertOtpDatabaseReady}=await import('../modules/auth/otp-readiness.js');
 await assertOtpDatabaseReady(prisma,env);
 if(env.GOOGLE_AUTH_MAIN_ENABLED){
  stage='VERIFY_GOOGLE_MAIN_READINESS';
  const {assertGoogleDatabaseReady}=await import('../modules/auth/google-auth.readiness.js');
  await assertGoogleDatabaseReady(prisma,{enabled:true,mainEnabled:true,clientId:env.GOOGLE_AUTH_CLIENT_ID,
   nodeEnv:env.NODE_ENV,host:env.APP_HOST,port:env.PORT,databaseUrl:env.DATABASE_URL,frontendOrigin:env.WEB_APP_URL});
  console.log('Main Google startup verified: schema ready | customer login ON | frontend '+env.WEB_APP_URL+' | no Google API call during startup');
 }
 if(env.PASSWORD_RESET_OTP_MAIN_ENABLED){
  const {assignmentEmailConfigured}=await import('../shared/email/booking-email.js');
  if(!assignmentEmailConfigured())throw Error('OTP_SMTP_NOT_CONFIGURED');
  console.log('Main OTP startup verified: routes ON | migration/schema verified | SMTP configured | no email sent during startup');
 }
 console.log('Main AI startup verified: backend 3000 | database dich_vu_sua_chua on 3306 | Free Tier only');
 console.log('AI settings: '+(settings?.enabled?'ON':settings?'OFF':'NOT INITIALIZED')+'. Configure small limits through Admin. No automatic Gemini request.');
 console.log('Main .env unchanged. Existing server, payment configuration and assignment worker use the normal startup path.');
 if(process.argv.includes('--check-only')){await prisma.$disconnect();console.log('READ_ONLY_STARTUP_CHECK_COMPLETE. No server, worker or Gemini call.');}
 else {stage='START_NORMAL_SERVER';await import('../server.js');}
}catch(error){
 const value=error instanceof Error?error.message:'';
 const detail=error as {code?:unknown;name?:unknown;meta?:{driverAdapterError?:{cause?:{originalCode?:unknown;kind?:unknown}}}};
 const safe=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_]{1,80}$/.test(v)?v:undefined;
 console.error(JSON.stringify({success:false,stage,code:/^[A-Z][A-Z0-9_]+$/.test(value)?value:'MAIN_AI_START_FAILED',errorType:safe(detail.name),databaseCode:safe(detail.code),driverCode:safe(detail.meta?.driverAdapterError?.cause?.originalCode),driverKind:safe(detail.meta?.driverAdapterError?.cause?.kind),action:'STOP. No migration, reset or automatic retry.'}));
 if(prisma)await prisma.$disconnect();process.exitCode=1;
}
