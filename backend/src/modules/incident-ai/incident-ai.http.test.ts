import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
// This test worker must never read the main .env or connect to an actual DB.
Object.assign(process.env,{DOTENV_CONFIG_PATH:'__no_env_for_incident_http_test__',NODE_ENV:'test',DATABASE_URL:'mysql://unused:unused@127.0.0.1:1/no_database',JWT_ACCESS_SECRET:'a'.repeat(64),JWT_REFRESH_SECRET:'b'.repeat(64),PAYMENT_FOUNDATION_ENABLED:'false',PAYMENT_MAIN_SANDBOX_ENABLED:'false',PAYPAL_SANDBOX_ENABLED:'false',VOUCHER_REWARDS_ENABLED:'false',PAYPAL_WEBHOOK_ENABLED:'false',PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:'false',INCIDENT_AI_ENABLED:'true',INCIDENT_AI_PERSISTENCE_ENABLED:'false',GEMINI_FREE_TIER_CONFIRMED:'true',GEMINI_API_KEY:'unit-test-placeholder',DISABLE_EMAIL:'true'});

test('HTTP analysis authenticates, checks role, validates upload and returns catalog-bound result without DB',async()=>{
 const {prisma}=await import('../../config/database.js');
 const {createAccessToken}=await import('../../shared/security/token.js');
 const {env}=await import('../../config/env.js');
 const originalUser=prisma.user.findUnique,originalDevice=prisma.deviceType.findFirst,network=globalThis.fetch;
 let userRole:'CUSTOMER'|'ADMIN'='CUSTOMER',providerCalls=0;
 prisma.user.findUnique=(async()=>({id:1n,role:userRole,status:'ACTIVE',tokenVersion:0,lockedUntil:null})) as unknown as typeof prisma.user.findUnique;
 prisma.deviceType.findFirst=(async()=>({id:1n,name:'Máy lạnh',problemTypes:[{id:2n,name:'Chảy nước',description:null}]})) as unknown as typeof prisma.deviceType.findFirst;
 globalThis.fetch=async(url,options)=>{
  if(String(url).startsWith('https://generativelanguage.googleapis.com/')){
   providerCalls++;return Response.json({modelVersion:'gemini-3.5-flash-lite',candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({deviceMatch:'MATCH',observations:['Có nước'],suggestions:[{problemTypeId:'2',explanation:'Có dấu hiệu nước đọng'}],questions:[],limitation:'Cần KTV kiểm tra'})}]}}]});
  }
  throw Error('Unexpected external request');
 };
 const {app}=await import('../../app.js');
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const address=server.address();assert.ok(address&&typeof address!=='string');const url=`http://127.0.0.1:${address.port}/api/v1/incident-ai/analyses`;
 const token=(role:'CUSTOMER'|'ADMIN')=>createAccessToken({userId:'1',role,tokenVersion:0});
 const form=(bytes:Uint8Array=Uint8Array.from([137,80,78,71,13,10,26,10]),size?:number)=>{
  const data=new FormData();data.set('deviceTypeId','1');data.set('description','Máy có nước nhỏ giọt');data.append('images',new Blob([size?new Uint8Array(size):new Uint8Array(bytes)],{type:'image/png'}),'fixture.png');return data;
 };
 try{
  assert.equal((await network(url,{method:'POST'})).status,401);
  userRole='ADMIN';assert.equal((await network(url,{method:'POST',headers:{authorization:`Bearer ${token('ADMIN')}`}})).status,403);userRole='CUSTOMER';
  const authorization={authorization:`Bearer ${token('CUSTOMER')}`};
  const availability=await network(url.replace('/analyses','/status'),{headers:authorization});assert.equal(availability.status,200);assert.equal((await availability.json() as {data:{enabled:boolean}}).data.enabled,false);
  const invalid=await network(url,{method:'POST',headers:authorization,body:form(Uint8Array.from([1,2,3]))});assert.equal(invalid.status,422);assert.equal(providerCalls,0);
  const oversized=await network(url,{method:'POST',headers:authorization,body:form(undefined,2*1024*1024+1)});assert.equal(oversized.status,422);assert.equal((await oversized.json() as {error:{code:string}}).error.code,'AI_UPLOAD_LIMIT');assert.equal(providerCalls,0);
  const success=await network(url,{method:'POST',headers:authorization,body:form()});assert.equal(success.status,200);
  const result=await success.json() as {data:{mode:string;persisted:boolean;suggestions:{name:string}[]}};assert.equal(result.data.mode,'ai');assert.equal(result.data.persisted,false);assert.equal(result.data.suggestions[0]?.name,'Chảy nước');assert.equal(providerCalls,1);
  env.INCIDENT_AI_ENABLED=false;
  prisma.user.findUnique=(async()=>{throw Error('Disabled endpoint must not query DB');}) as unknown as typeof prisma.user.findUnique;
  const disabled=await network(url,{method:'POST'});assert.equal(disabled.status,503);assert.equal((await disabled.json() as {error:{code:string}}).error.code,'AI_DISABLED');assert.equal(providerCalls,1);
  prisma.user.findUnique=(async()=>({id:1n,role:userRole,status:'ACTIVE',tokenVersion:0,lockedUntil:null})) as unknown as typeof prisma.user.findUnique;
  const adminUrl=url.replace('/incident-ai/analyses','/admin/incident-ai/settings');
  assert.equal((await network(adminUrl)).status,401);
  assert.equal((await network(adminUrl,{headers:authorization})).status,403);
  userRole='ADMIN';const offAdmin=await network(adminUrl,{headers:{authorization:`Bearer ${token('ADMIN')}`}});assert.equal(offAdmin.status,503);assert.equal((await offAdmin.json() as {error:{code:string}}).error.code,'AI_STORAGE_DISABLED');
 }finally{
  globalThis.fetch=network;prisma.user.findUnique=originalUser;prisma.deviceType.findFirst=originalDevice;env.INCIDENT_AI_ENABLED=true;
  server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));await prisma.$disconnect();
 }
});
