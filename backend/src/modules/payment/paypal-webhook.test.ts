import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaypalWebhookService,type WebhookDependencies,type WebhookRecord} from './paypal-webhook.service.js';
import {createPaypalClient} from './paypal-client.js';
import {createPaypalInspectionService} from './paypal-inspection.service.js';
import {notifyAdminsOfSandboxPayment} from './payment-admin-notification.js';
import {Prisma,type PaymentTransaction} from '../../generated/prisma/client.js';
const headers={'paypal-auth-algo':'SHA256withRSA','paypal-cert-url':'https://api.sandbox.paypal.com/v1/notifications/certs/TEST','paypal-transmission-id':'transmission','paypal-transmission-sig':'signature','paypal-transmission-time':'2026-11-21T01:00:00Z'};
const event=(type='PAYMENT.CAPTURE.COMPLETED')=>({id:'EVENT123',event_type:type,resource:{id:type==='CHECKOUT.ORDER.APPROVED'?'ORDER123':'CAPTURE123',supplementary_data:{related_ids:{order_id:'ORDER123'}}}});
function fixture(overrides:Partial<WebhookDependencies>={}){
  const records=new Map<string,WebhookRecord>();const calls:string[]=[];
  const deps:WebhookDependencies={assertEnabled:()=>{},webhookId:'WEBHOOK123',verify:async()=>{calls.push('verify');return true;},findEvent:async id=>records.get(id)??null,saveEvent:async e=>{calls.push('save');const r=records.get(e.id)??{payloadHash:e.hash,status:'VERIFIED'};records.set(e.id,r);return r;},findPayment:async orderId=>({id:'local',initiatedByUserId:1n,paypalOrderId:orderId,environment:'SANDBOX'}),reconcile:async(_p,capture)=>{calls.push('reconcile:'+capture);return {paid:true};},finish:async(id,status)=>{records.get(id)!.status=status;},...overrides};
  return {receive:createPaypalWebhookService(deps),records,calls};
}
test('Disabled webhook does not verify or access stores',async()=>{const f=fixture({assertEnabled:()=>{throw Error('OFF')}});await assert.rejects(f.receive(event(),headers));assert.deepEqual(f.calls,[]);});
test('Invalid signature never writes or reconciles',async()=>{const f=fixture({verify:async()=>false});await assert.rejects(f.receive(event(),headers));assert.deepEqual(f.calls,[]);});
test('Missing signature headers rejected before provider call',async()=>{const f=fixture();await assert.rejects(f.receive(event(),{}));assert.deepEqual(f.calls,[]);});
test('Certificate URL cannot target arbitrary hosts',async()=>{const f=fixture();await assert.rejects(f.receive(event(),{...headers,'paypal-cert-url':'https://localhost/v1/notifications/certs/x'}));assert.deepEqual(f.calls,[]);});
test('Verified redelivery rechecks idempotent completion for notice repair',async()=>{const f=fixture();assert.equal((await f.receive(event(),headers)).paid,true);assert.equal((await f.receive(event(),headers)).duplicate,true);assert.equal(f.calls.filter(c=>c.startsWith('reconcile')).length,2);assert.ok(f.calls.includes('reconcile:CAPTURE123'));});
test('Same event ID with changed payload rejected',async()=>{const f=fixture();await f.receive(event(),headers);await assert.rejects(f.receive({...event(),summary:'changed'},headers));});
test('Approved order triggers server capture without browser callback',async()=>{const f=fixture();await f.receive(event('CHECKOUT.ORDER.APPROVED'),headers);assert.ok(f.calls.includes('reconcile:undefined'));});
test('Pending result requests delivery retry',async()=>{const f=fixture({reconcile:async()=>({paid:false})});await assert.rejects(f.receive(event(),headers));assert.equal(f.records.get('EVENT123')?.status,'RETRY');});
test('Provider error does not complete event and retry can recover',async()=>{let unavailable=true;const f=fixture({reconcile:async()=>{if(unavailable)throw Error('network');return {paid:true};}});await assert.rejects(f.receive(event(),headers));unavailable=false;assert.equal((await f.receive(event(),headers)).paid,true);});
test('Unknown order is retained for retry, never marked paid',async()=>{const f=fixture({findPayment:async()=>null});await assert.rejects(f.receive(event(),headers));assert.equal(f.records.get('EVENT123')?.status,'RETRY');assert.ok(!f.calls.some(c=>c.startsWith('reconcile')));});
test('Unsupported event is acknowledged without collecting money',async()=>{const f=fixture();assert.equal((await f.receive(event('PAYMENT.CAPTURE.DENIED'),headers)).ignored,true);assert.ok(!f.calls.some(c=>c.startsWith('reconcile')));});
test('PayPal verification uses Sandbox endpoint and exact signed message',async()=>{let sent:Record<string,unknown>|undefined;const transport:typeof fetch=async(url,init)=>{if(String(url).endsWith('/token'))return Response.json({access_token:'unit-token'});assert.equal(String(url),'https://api-m.sandbox.paypal.com/v1/notifications/verify-webhook-signature');sent=JSON.parse(String(init?.body));return Response.json({verification_status:'SUCCESS'});};const body={webhook_id:'WH123',webhook_event:event()};assert.equal(await createPaypalClient('unit','unit',transport).verifyWebhook!(body),true);assert.deepEqual(sent,body);});
test('Completed local payment still rejects a different webhook capture ID',async()=>{
  const payment={id:'p',initiatedByUserId:1n,purpose:'INSPECTION',environment:'SANDBOX',status:'COMPLETED',paypalCaptureId:'CAPTURE123'} as PaymentTransaction;
  const tx={paymentTransaction:{findUnique:async()=>payment}};
  const unused=async()=>{throw Error('Provider must not be called')};
  const service=createPaypalInspectionService({enabled:()=>true,nodeEnvironment:()=> 'test',assertConfigured:()=>{},merchantId:'M',webUrl:'http://localhost',transaction:async fn=>fn(tx as unknown as Prisma.TransactionClient),gateway:{create:unused,order:unused,capture:unused,captureDetails:unused}});
  await assert.rejects(service.capture('p',{userId:'1',role:'CUSTOMER'},'WRONG123'));
});
test('Admin notices use server snapshot, Sandbox wording and no manual confirmation',async()=>{
  let inserted:unknown;
  const tx={$queryRaw:async()=>[],paymentTransactionEvent:{findUnique:async()=>null,create:async()=>({})},user:{findMany:async()=>[{id:1n},{id:2n}]},serviceRequest:{findUniqueOrThrow:async()=>({code:'SR-TEST'})},dispatchNotification:{findMany:async()=>[],createMany:async(data:unknown)=>{inserted=data;}}};
  await notifyAdminsOfSandboxPayment(tx as unknown as Prisma.TransactionClient,{serviceRequestId:3n,amountVnd:new Prisma.Decimal(80000),amountUsd:new Prisma.Decimal('3.20'),purpose:'INSPECTION'} as PaymentTransaction);
  const data=(inserted as {data:Array<{body:string;emailPending:boolean}>}).data;
  assert.equal(data.length,2);assert.ok(data.every(d=>d.body.includes('80000 VND')&&d.body.includes('không phải tiền thật')&&!d.emailPending));
});
test('Notice repair skips existing recipients and audit marker prevents repeats',async()=>{
 let marked=false,inserted=0,locks=0;
 const tx={$queryRaw:async()=>{locks++;return [];},paymentTransactionEvent:{findUnique:async()=>marked?{}:null,create:async()=>{marked=true;}},user:{findMany:async()=>[{id:1n},{id:2n}]},serviceRequest:{findUniqueOrThrow:async()=>({code:'SR-TEST'})},dispatchNotification:{findMany:async()=>[{userId:1n}],createMany:async(input:{data:unknown[]})=>{inserted+=input.data.length;}}};
 const payment={id:'payment-test',serviceRequestId:3n,amountVnd:new Prisma.Decimal(70000),amountUsd:new Prisma.Decimal('2.80'),purpose:'REPAIR'} as PaymentTransaction;
 await notifyAdminsOfSandboxPayment(tx as unknown as Prisma.TransactionClient,payment);
 await notifyAdminsOfSandboxPayment(tx as unknown as Prisma.TransactionClient,payment);
 assert.equal(inserted,1);assert.equal(locks,2);assert.equal(marked,true);
});
test('Processed redelivery still verifies signature before notice repair',async()=>{
 let valid=true;const f=fixture({verify:async()=>valid});await f.receive(event(),headers);valid=false;
 await assert.rejects(f.receive(event(),headers));assert.equal(f.calls.filter(c=>c.startsWith('reconcile')).length,1);
});
