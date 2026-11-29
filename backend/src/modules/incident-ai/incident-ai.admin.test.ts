import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {PrismaClient,IncidentAiSettings} from '../../generated/prisma/client.js';
import {createIncidentAiAdminService,incidentSettingsDto} from './incident-ai.admin-service.js';
import {incidentAdminSettingsSchema,incidentAdminListSchema} from './incident-ai.admin-schema.js';
const initial=():IncidentAiSettings=>({id:1,enabled:false,freeTierConfirmed:true,model:'gemini-3.5-flash-lite',fallbackEnabled:false,userDailyLimit:10,userMinuteLimit:3,globalDailyLimit:100,globalConcurrency:2,version:1,updatedByUserId:null,createdAt:new Date(),updatedAt:new Date()});
function fixture(value:IncidentAiSettings|null=initial()){
 let current=value,audits=0,transactions=0;
 const tx={$queryRaw:async()=>[{port:3308n,db:'fixlink_payment_test',dir:'D:/DATN/.cache/mariadb-payment-3308/data/',now:new Date()}],incidentAiSettings:{findUnique:async()=>current,update:async({data}:{data:Record<string,unknown>})=>{current={...current!,...data,version:current!.version+1,updatedAt:new Date()} as IncidentAiSettings;return current;},create:async({data}:{data:Partial<IncidentAiSettings>})=>{current={...initial(),...data};return current;}},securityAuditLog:{create:async()=>{audits++;return {};}}};
 const db={$transaction:async(fn:(client:unknown)=>Promise<unknown>)=>{transactions++;return fn(tx);}} as unknown as PrismaClient;
 return {service:createIncidentAiAdminService(db,()=>{}),db,state:()=>({current,audits,transactions})};
}
test('Admin input rejects model/key/fallback changes and unsafe quotas',()=>{
 const base={expectedVersion:1,reason:'Test configuration'};
 for(const extra of [{model:'another-model'},{apiKey:'secret'},{fallbackEnabled:true},{globalConcurrency:3},{userDailyLimit:0}])assert.equal(incidentAdminSettingsSchema.safeParse({...base,...extra}).success,false);
 assert.equal(incidentAdminSettingsSchema.safeParse(base).success,false);assert.equal(incidentAdminListSchema.safeParse({pageSize:1000}).success,false);
});
test('Admin DTO only exposes allowlisted settings, never key or raw config',()=>{
 const dto=incidentSettingsDto({...initial(),apiKey:'do-not-expose'} as IncidentAiSettings);assert.equal('apiKey' in dto,false);assert.equal(dto.model,'gemini-3.5-flash-lite');assert.equal(dto.fallbackEnabled,false);
});
test('Admin OFF/storage target gate runs before database access',async()=>{
 const f=fixture();const denied=createIncidentAiAdminService(f.db,()=>{throw Error('OFF');});await assert.rejects(denied.settings(),/OFF/);assert.equal(f.state().transactions,0);
});
test('Settings update increments version and creates one audit entry',async()=>{
 const f=fixture();const result=await f.service.updateSettings({expectedVersion:1,enabled:true,reason:'Enable test AI'},1n,null);assert.equal(result.version,2);assert.equal(result.enabled,true);assert.equal(f.state().audits,1);
 await assert.rejects(f.service.updateSettings({expectedVersion:1,enabled:false,reason:'Stale configuration'},1n,null),{code:'AI_SETTINGS_CONFLICT'});assert.equal(f.state().audits,1);
});
test('Cannot enable without Free Tier attestation',async()=>{
 const f=fixture({...initial(),freeTierConfirmed:false});await assert.rejects(f.service.updateSettings({expectedVersion:1,enabled:true,reason:'Enable test AI'},1n,null),{code:'AI_FREE_TIER_REQUIRED'});assert.equal(f.state().audits,0);
});
test('Settings initialization starts OFF',async()=>{
 const f=fixture(null);await assert.rejects(f.service.updateSettings({expectedVersion:0,enabled:true,freeTierConfirmed:true,reason:'Initialize settings'},1n,null),{code:'AI_SETTINGS_INITIALIZE_OFF'});
 const result=await f.service.updateSettings({expectedVersion:0,enabled:false,reason:'Initialize settings'},1n,null);assert.equal(result.enabled,false);assert.equal(result.version,1);assert.equal(f.state().audits,1);
});
