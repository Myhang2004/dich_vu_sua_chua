import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIncidentAnalysisService} from './incident-ai.service.js';
import {createIncidentQuota} from './incident-ai.quota.js';
import {createGeminiIncidentProvider} from './gemini-incident.provider.js';
const catalog={deviceId:'1',deviceName:'Máy lạnh',problems:[{id:'2',name:'Chảy nước',description:null}]};
const output={deviceMatch:'MATCH',observations:['Có nước nhìn thấy'],suggestions:[{problemTypeId:'2',explanation:'Có dấu hiệu nước đọng.'}],questions:[],limitation:'Cần KTV kiểm tra thực tế.'};
const input={deviceTypeId:'1',description:'Máy có nước nhỏ giọt'};
const images=[{mimeType:'image/png',bytes:Buffer.from([137,80,78,71,13,10,26,10])}];
test('Disabled feature does not read catalog, quota or provider',async()=>{
 const unused=()=>{throw Error('Must not call');};const service=createIncidentAnalysisService({enabled:()=>false,loadCatalog:unused,acquire:unused,analyze:unused});await assert.rejects(service.analyze('1',input,images),{code:'AI_DISABLED'});
});
test('Canonical names come from catalog; successful response is explicitly not persisted',async()=>{
 let released=false;const service=createIncidentAnalysisService({enabled:()=>true,loadCatalog:async()=>catalog,acquire:()=>()=>{released=true;},analyze:async()=>output});
 const result=await service.analyze('1',input,images);assert.equal(result.suggestions[0]?.name,'Chảy nước');assert.equal(result.mode,'ai');assert.equal(result.persisted,false);assert.equal(released,true);
});
for(const [name,result] of [['unknown ID',{...output,suggestions:[{problemTypeId:'99',explanation:'x'}]}],['duplicate IDs',{...output,suggestions:[...output.suggestions,...output.suggestions]}],['wrong device',{...output,deviceMatch:'MISMATCH'}],['unexpected fields',{...output,inspectionFee:1}]] as const){
 test(`Reject ${name} and release concurrent slot`,async()=>{let released=false;const service=createIncidentAnalysisService({enabled:()=>true,loadCatalog:async()=>catalog,acquire:()=>()=>{released=true;},analyze:async()=>result});await assert.rejects(service.analyze('1',input,images));assert.equal(released,true);});
}
test('Missing catalog or invalid input does not consume quota',async()=>{
 let acquired=0;const service=createIncidentAnalysisService({enabled:()=>true,loadCatalog:async()=>null,acquire:()=>{acquired++;return ()=>{};},analyze:async()=>output});await assert.rejects(service.analyze('1',input,images));await assert.rejects(service.analyze('1',{...input,price:1},images));assert.equal(acquired,0);
});
test('Provider failure propagates without fake output and releases slot',async()=>{
 let released=false;const service=createIncidentAnalysisService({enabled:()=>true,loadCatalog:async()=>catalog,acquire:()=>()=>{released=true;},analyze:async()=>{throw Error('network');}});await assert.rejects(service.analyze('1',input,images),/network/);assert.equal(released,true);
});
test('Quota prevents parallel calls, limits daily attempts and resets the next UTC day',()=>{
 let now=Date.parse('2026-11-24T10:00:00Z');const quota=createIncidentQuota({perDay:2,perMinute:3,globalPerDay:3,concurrency:2},()=>now);
 const release=quota.acquire('1');assert.throws(()=>quota.acquire('1'),{code:'AI_BUSY'});release();release();quota.acquire('1')();assert.throws(()=>quota.acquire('1'),{code:'AI_USAGE_LIMIT'});
 quota.acquire('2')();assert.throws(()=>quota.acquire('3'),{code:'AI_USAGE_LIMIT'});now+=86400000;quota.acquire('1')();
});
test('Provider quota errors are sanitized, not retried or switched to fallback',async()=>{
 let calls=0;const provider=createGeminiIncidentProvider('private-key',async()=>{calls++;return new Response('private-key',{status:429});});await assert.rejects(provider.analyze({description:'test',images,catalog}),{code:'AI_PROVIDER_QUOTA'});assert.equal(calls,1);
});
test('Provider sends image, description and server catalog only to pinned model',async()=>{
 const provider=createGeminiIncidentProvider('private-key',async(url,options)=>{
 assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');assert.equal(options?.redirect,'error');assert.ok(!String(url).includes('private-key'));
 const body=JSON.parse(String(options?.body));assert.equal(body.contents[0].parts[1].inlineData.mimeType,'image/png');assert.ok(body.contents[0].parts[0].text.includes('Chảy nước'));assert.equal(body.tools,undefined);
 return Response.json({modelVersion:'gemini-3.5-flash-lite',candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(output)}]}}]});
 });assert.deepEqual(await provider.analyze({description:'test',images,catalog}),output);
});
test('Unexpected provider model version is refused',async()=>{
 const provider=createGeminiIncidentProvider('private-key',async()=>Response.json({modelVersion:'another-model'}));await assert.rejects(provider.analyze({description:'test',images,catalog}),{code:'AI_MODEL_MISMATCH'});
});
