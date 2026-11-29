import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {IncidentAiAnalysis,PrismaClient} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {createPersistedIncidentService,storedAnalysisDto} from './incident-ai.persisted-service.js';
import {createIncidentAiStore,type IncidentAiStore} from './incident-ai.store.js';
import {assertIncidentPersistenceTarget} from './incident-ai.persistence-policy.js';
const url='mysql://test:placeholder@127.0.0.1:3308/fixlink_ai_storage_20261124075805602_25e47cf2';
test('Storage supports only reviewed local test databases',()=>{
 assertIncidentPersistenceTarget(url,'test');assertIncidentPersistenceTarget('mysql://test:placeholder@127.0.0.1:3308/fixlink_payment_test','development');
 for(const invalid of [url.replace('3308','3306'),url.replace('127.0.0.1','remote'),url.replace('fixlink_ai_storage_20261124075805602_25e47cf2','other'),url+'?database=other'])assert.throws(()=>assertIncidentPersistenceTarget(invalid,'test'));
 assert.throws(()=>assertIncidentPersistenceTarget(url,'production'));
});
test('Denied storage target does not open transaction or query new tables',async()=>{
 const db={$transaction:()=>{throw Error('Must not access DB');}} as unknown as PrismaClient;
 const store=createIncidentAiStore(db,()=>assertIncidentPersistenceTarget(url.replace('3308','3306'),'test'));
 await assert.rejects(store.usage(1n),{code:'AI_STORAGE_TARGET_DISABLED'});
});
const catalog={deviceId:'1',deviceName:'Máy lạnh',problems:[{id:'2',name:'Chảy nước',description:null}]};
const output={deviceMatch:'MATCH',observations:['Có nước'],suggestions:[{problemTypeId:'2',explanation:'Có dấu hiệu chảy nước'}],questions:[],limitation:'Cần KTV kiểm tra thực tế.'};
function row(status:IncidentAiAnalysis['status']='RESERVED'):IncidentAiAnalysis{return {id:randomUUID(),customerId:1n,deviceTypeId:1n,serviceRequestId:null,idempotencyKey:randomUUID(),inputHash:'a'.repeat(64),activeUserKey:'1',status,description:'test',imageMetadata:[],catalogSnapshot:{},requestedModel:'gemini-3.5-flash-lite',returnedModel:null,promptVersion:'incident-v1',settingsVersion:1,quotaDay:new Date(),result:null,errorCode:null,leaseToken:randomUUID(),leaseUntil:new Date(Date.now()+90000),startedAt:null,finishedAt:null,expiresAt:new Date(Date.now()+86400000),createdAt:new Date(),updatedAt:new Date()};}
const images=[{mimeType:'image/png',bytes:Buffer.from([137,80,78,71,13,10,26,10])}],input={deviceTypeId:'1',description:'Máy có nước nhỏ giọt'};
function fixture(failure=false){
 let providerCalls=0,starts=0,finished=0;
 let current=row(),savedHash='';
 const store:IncidentAiStore={
 reserve:async args=>{if(savedHash){if(savedHash!==args.inputHash)throw new AppError(409,'AI_IDEMPOTENCY_CONFLICT','Conflict');return {created:false,row:current};}savedHash=args.inputHash;return {created:true,row:current};},
 start:async()=>{starts++;},finish:async(_row,result,errorCode)=>{finished++;current={...current,status:errorCode?'FAILED':'SUCCEEDED',result:result as IncidentAiAnalysis['result'],errorCode:errorCode??null,returnedModel:errorCode?null:'gemini-3.5-flash-lite'};return current;},
 get:async()=>current,usage:async()=>({dailyLimit:10,used:1,remaining:9,resetAt:new Date().toISOString(),timezone:'UTC'}),
 };
 const service=createPersistedIncidentService({enabled:()=>true,store,loadCatalog:async()=>catalog,analyze:async()=>{providerCalls++;if(failure)throw new AppError(429,'AI_PROVIDER_QUOTA','Quota');return output;}});
 return {service,state:()=>({providerCalls,starts,finished,current})};
}
test('Successful persisted analysis replays without another provider call',async()=>{
 const f=fixture(),key=randomUUID();const first=await f.service.analyze('1',input,images,key),second=await f.service.analyze('1',input,images,key);
 assert.equal(first.persisted,true);assert.equal(first.status,'SUCCEEDED');assert.equal(first.id,second.id);assert.equal(f.state().providerCalls,1);assert.equal(f.state().finished,1);
 await assert.rejects(f.service.analyze('1',{...input,description:'Changed'},images,key),{code:'AI_IDEMPOTENCY_CONFLICT'});
});
test('Failed provider attempt is recorded once and is not automatically retried',async()=>{
 const f=fixture(true),key=randomUUID();await assert.rejects(f.service.analyze('1',input,images,key),{code:'AI_PROVIDER_QUOTA'});const replay=await f.service.analyze('1',input,images,key);
 assert.equal(replay.status,'FAILED');assert.equal(f.state().providerCalls,1);assert.equal(f.state().current.result,null);
});
test('Missing idempotency key is rejected before provider',async()=>{const f=fixture();await assert.rejects(f.service.analyze('1',input,images,undefined));assert.equal(f.state().providerCalls,0);});
test('Expired result content is not exposed by DTO',()=>{const expired={...row('SUCCEEDED'),expiresAt:new Date(0),result:{observations:['old content']}};const dto=storedAnalysisDto(expired);assert.equal(dto.contentExpired,true);assert.equal('observations' in dto,false);});
