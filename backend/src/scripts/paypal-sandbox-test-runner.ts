// Isolated launcher: no .env import; credentials supplied only through stdin.
import {randomBytes} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {PrismaClient} from '../generated/prisma/client.js';
import {PrismaMariaDb} from '@prisma/adapter-mariadb';
const chunks:Buffer[]=[];for await(const part of process.stdin)chunks.push(Buffer.from(part));
const bytes=Buffer.concat(chunks);
const input=JSON.parse(bytes.toString('utf8')) as {mode:string;password:string;clientId?:string;secret?:string;merchantId?:string;enableVouchers?:boolean;webhookId?:string};bytes.fill(0);chunks.forEach(b=>b.fill(0));
try{
  if(!input.password)throw Error('Missing password');
  const probe=new PrismaClient({adapter:new PrismaMariaDb({host:'127.0.0.1',port:3308,user:'root',password:input.password,database:'fixlink_payment_test'}),log:[],errorFormat:'minimal'});
  try{const [row]=await probe.$queryRaw<Array<{version:string;port:bigint;dir:string;db:string}>>`SELECT VERSION() AS version,@@port AS port,@@datadir AS dir,DATABASE() AS db`;if(!row||Number(row.port)!==3308||row.db!=='fixlink_payment_test'||row.dir.replaceAll('\\','/').toLowerCase()!=='d:/datn/.cache/mariadb-payment-3308/data/'||!row.version.startsWith('10.4.32'))throw Error('Wrong test instance');const migration=await probe.$queryRaw<Array<{n:bigint}>>`SELECT COUNT(*) AS n FROM _prisma_migrations WHERE migration_name='20261116090000_payment_foundation' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;if(Number(migration[0]?.n)!==1)throw Error('Payment migration missing');}finally{await probe.$disconnect();}
  if(input.mode==='voucherIntegration'||input.mode==='repairIntegration'){
    const {runVoucherCheckoutIntegration}=await import('./voucher-checkout.integration.js');
    const result=await runVoucherCheckoutIntegration(input.password,input.mode==='repairIntegration'?'REPAIR':'INSPECTION');
    const dir=path.resolve('.cache/paypal-step6');mkdirSync(dir,{recursive:true});writeFileSync(path.join(dir,`${input.mode==='repairIntegration'?'repair':'voucher'}-integration-${Date.now()}.json`),JSON.stringify(result,null,2),{flag:'wx'});console.log(JSON.stringify(result));
  }else if(input.mode==='integration'||input.mode==='webhookIntegration'){
    const {runPaypalIntegration}=await import('./paypal-inspection.integration.js');
    const result=await runPaypalIntegration(input.password,input.mode==='webhookIntegration');
    const dir=path.resolve('.cache/paypal-step6');mkdirSync(dir,{recursive:true});
    writeFileSync(path.join(dir,`integration-${Date.now()}.json`),JSON.stringify({success:true,database:'fixlink_payment_test',port:3308,...result},null,2),{flag:'wx'});
    console.log(JSON.stringify(result));
  }else if(input.mode==='backend'){
    if(!input.clientId||!input.secret||!/^[A-Z0-9]{8,30}$/.test(input.merchantId??''))throw Error('Missing Sandbox configuration');
    if(input.enableVouchers){
      const {readdirSync,readFileSync}=await import('node:fs');const folder=path.resolve('.cache/paypal-step6');
      const reports=readdirSync(folder).filter(n=>/^voucher-integration-\d+\.json$/.test(n)).sort();
      if(!reports.length||JSON.parse(readFileSync(path.join(folder,reports.at(-1)!),'utf8')).success!==true)throw Error('Run voucherIntegration successfully before enabling rewards');
    }
    Object.assign(process.env,{
      DOTENV_CONFIG_PATH:path.resolve('.cache/paypal-step6/no-main-env'),DOTENV_CONFIG_QUIET:'true',
      NODE_ENV:'test',APP_HOST:'127.0.0.1',PORT:'3001',DATABASE_URL:`mysql://root:${encodeURIComponent(input.password)}@127.0.0.1:3308/fixlink_payment_test`,
      JWT_ACCESS_SECRET:randomBytes(48).toString('hex'),JWT_REFRESH_SECRET:randomBytes(48).toString('hex'),JWT_ISSUER:'fixlink-paypal-test',JWT_AUDIENCE:'fixlink-paypal-test',AUTH_COOKIE_NAME:'fixlink_paypal_test_refresh',
      COOKIE_SECURE:'false',COOKIE_SAME_SITE:'strict',WEB_APP_URL:'http://127.0.0.1:5174',CORS_ORIGINS:'http://127.0.0.1:5174',DISABLE_EMAIL:'true',
      PAYMENT_FOUNDATION_ENABLED:'true',PAYPAL_SANDBOX_ENABLED:'true',PAYPAL_MODE:'sandbox',PAYPAL_CLIENT_ID:input.clientId,PAYPAL_CLIENT_SECRET:input.secret,PAYPAL_SANDBOX_MERCHANT_ID:input.merchantId,
      PAYMENT_MAIN_SANDBOX_ENABLED:'false',
      PAYPAL_WEBHOOK_ENABLED:input.webhookId?'true':'false',PAYPAL_SANDBOX_WEBHOOK_ID:input.webhookId??'',
      INSPECTION_BANK_ENABLED:'false',
      VOUCHER_REWARDS_ENABLED:input.enableVouchers?'true':'false',
    });
    const {app}=await import('../app.js');const {prisma}=await import('../config/database.js');
    const {env}=await import('../config/env.js');const {assertPaymentDatabaseReady}=await import('../modules/payment/payment-readiness.js');await assertPaymentDatabaseReady(prisma,env);
    const server=app.listen(3001,'127.0.0.1',(error?:Error)=>{if(!error)console.log('Sandbox test backend: http://127.0.0.1:3001 | DB 3308 only | email/assignment worker OFF');});
    server.on('error',(error:NodeJS.ErrnoException)=>{console.error(error.code==='EADDRINUSE'?'Port 3001 is already used by another process. Stop the previous test backend first.':'Test backend could not start. Main backend was not changed.');process.exitCode=1;void prisma.$disconnect();});
    const close=()=>server.close(()=>void prisma.$disconnect().then(()=>process.exit(0)));
    process.on('SIGINT',close);process.on('SIGTERM',close);
  }else throw Error('Invalid launcher mode');
}catch(error){console.error(JSON.stringify({stopped:true,code:(error as {code?:string}).code??'STEP6_STOP',message:'Isolated check failed; do not reset or migrate. Return to chat.'}));process.exitCode=1;}
finally{input.password='';input.secret='';input.clientId='';}
