import test from 'node:test';
import assert from 'node:assert/strict';
import {Prisma,type PaymentTransaction} from '../../generated/prisma/client.js';
import {verifyPaypalCapture,verifyPaypalOrder,createPaypalInspectionService,type PaypalDependencies} from './paypal-inspection.service.js';
import {approvalLink,createPaypalClient,type PaypalOrder,type PaypalCapture} from './paypal-client.js';
const p={id:'local-payment',paypalOrderId:'ORDER123',amountUsd:new Prisma.Decimal('2.80')} as PaymentTransaction;
const order=():PaypalOrder=>({id:'ORDER123',status:'COMPLETED',intent:'CAPTURE',purchase_units:[{reference_id:p.id,custom_id:p.id,invoice_id:`FL-SB-${p.id}`,payee:{merchant_id:'MERCHANT123'},amount:{currency_code:'USD',value:'2.80'},payments:{captures:[{id:'CAPTURE123',status:'COMPLETED',amount:{currency_code:'USD',value:'2.80'}}]}}]});
const capture=():PaypalCapture=>({id:'CAPTURE123',status:'COMPLETED',final_capture:true,amount:{currency_code:'USD',value:'2.80'},supplementary_data:{related_ids:{order_id:'ORDER123'}}});
test('Verified completed capture is accepted',()=>verifyPaypalCapture(order(),capture(),p,'MERCHANT123'));
for(const [name,mutate] of Object.entries({
  order:(o:PaypalOrder)=>{o.id='OTHER'},intent:(o:PaypalOrder)=>{o.intent='AUTHORIZE'},merchant:(o:PaypalOrder)=>{o.purchase_units![0]!.payee!.merchant_id='OTHER'},
  reference:(o:PaypalOrder)=>{o.purchase_units![0]!.reference_id='OTHER'},custom:(o:PaypalOrder)=>{o.purchase_units![0]!.custom_id='OTHER'},invoice:(o:PaypalOrder)=>{o.purchase_units![0]!.invoice_id='OTHER'},
  currency:(o:PaypalOrder)=>{o.purchase_units![0]!.amount!.currency_code='EUR'},amount:(o:PaypalOrder)=>{o.purchase_units![0]!.amount!.value='2.79'},extraUnit:(o:PaypalOrder)=>{o.purchase_units!.push(o.purchase_units![0]!)},
  pending:(o:PaypalOrder)=>{o.status='APPROVED'},captureId:(o:PaypalOrder)=>{o.purchase_units![0]!.payments!.captures![0]!.id='OTHER'},extraCapture:(o:PaypalOrder)=>{o.purchase_units![0]!.payments!.captures!.push(capture())},
})){test(`Reject mismatched ${name}`,()=>{const o=order();mutate(o);assert.throws(()=>verifyPaypalCapture(o,capture(),p,'MERCHANT123'));});}
for(const [name,mutate] of Object.entries({status:(c:PaypalCapture)=>{c.status='PENDING'},amount:(c:PaypalCapture)=>{c.amount.value='3.00'},currency:(c:PaypalCapture)=>{c.amount.currency_code='EUR'},order:(c:PaypalCapture)=>{c.supplementary_data!.related_ids!.order_id='OTHER'},partial:(c:PaypalCapture)=>{c.final_capture=false}}))test(`Reject capture ${name}`,()=>{const c=capture();mutate(c);assert.throws(()=>verifyPaypalCapture(order(),c,p,'MERCHANT123'));});
test('Unapproved order still validates identity but cannot be PAID',()=>{const o=order();o.status='CREATED';verifyPaypalOrder(o,p,'MERCHANT123');assert.throws(()=>verifyPaypalCapture(o,capture(),p,'MERCHANT123'));});
test('Only sandbox approval URLs accepted',()=>{assert.equal(approvalLink({id:'X',status:'CREATED',links:[{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token=X'}]})?.startsWith('https://www.sandbox.paypal.com/'),true);assert.throws(()=>approvalLink({id:'X',status:'CREATED',links:[{rel:'approve',href:'https://paypal.com/checkout'}]}));});
test('Network errors are sanitized and never return tokens',async()=>{const client=createPaypalClient('private-id','private-secret',async()=>{throw Error('private-secret')});await assert.rejects(client.order('ORDER123'),e=>e instanceof Error&&!e.message.includes('private-secret'));});
test('Sandbox endpoint, auth, and idempotency headers',async()=>{
  const calls:Array<{url:string;init?:RequestInit}>=[];
  const transport:typeof fetch=async(input,init)=>{const url=String(input);calls.push({url,...(init?{init}:{})});return new Response(JSON.stringify(url.endsWith('/token')?{access_token:'test-only-token'}:order()),{status:200,headers:{'content-type':'application/json'}})};
  await createPaypalClient('test','test',transport).capture('ORDER123','same-key');
  assert.ok(calls.every(c=>c.url.startsWith('https://api-m.sandbox.paypal.com/')));
  assert.equal((calls[1]!.init!.headers as Record<string,string>)['PayPal-Request-Id'],'same-key');
});
test('Repair creation is blocked before provider calls until customer confirms',async()=>{
  let externalCalls=0;
  const tx={$queryRaw:async()=>[],serviceRequest:{findUnique:async()=>({id:1n,customerId:1n,isTestRequest:false})},repairCompletion:{findUnique:async()=>({customerConfirmedAt:null})}};
  const unused=async()=>{throw Error('Should not call PayPal')};
  const service=createPaypalInspectionService({assertConfigured:()=>{},enabled:()=>true,nodeEnvironment:()=> 'test',transaction:async fn=>fn(tx as unknown as Prisma.TransactionClient),gateway:{create:async()=>{externalCalls++;throw Error('Should not call PayPal')},order:unused,capture:unused,captureDetails:unused},merchantId:'MERCHANT123',webUrl:'http://127.0.0.1:5174'});
  await assert.rejects(service.create(1n,{userId:'1',role:'CUSTOMER'},'REPAIR'),e=>(e as {code:string}).code==='CUSTOMER_COMPLETION_REQUIRED');
  assert.equal(externalCalls,0);
});
test('Repair return status is customer-scoped and retains payment purpose',async()=>{
  const payment={...p,serviceRequestId:1n,initiatedByUserId:1n,purpose:'REPAIR',environment:'SANDBOX',status:'COMPLETED',amountVnd:new Prisma.Decimal(322000),amountUsd:new Prisma.Decimal('12.88'),exchangeRate:new Prisma.Decimal(25000)} as PaymentTransaction;
  const tx={paymentTransaction:{findUnique:async()=>payment}};
  const service=createPaypalInspectionService({assertConfigured:()=>{},enabled:()=>true,nodeEnvironment:()=> 'test',transaction:async fn=>fn(tx as unknown as Prisma.TransactionClient),gateway:{},merchantId:'MERCHANT123',webUrl:'http://127.0.0.1:5174'} as PaypalDependencies);
  const result=await service.status(payment.id,{userId:'1',role:'CUSTOMER'});assert.equal(result.purpose,'REPAIR');assert.equal(result.amountVnd,'322000');assert.equal(result.amountUsd,'12.88');
  await assert.rejects(service.status(payment.id,{userId:'2',role:'CUSTOMER'}));
});
test('Non-customer cannot create repair orders',async()=>{
  const service=createPaypalInspectionService({assertConfigured:()=>{},transaction:()=>{throw Error('Should not access DB')}} as unknown as PaypalDependencies);
  await assert.rejects(service.create(1n,{userId:'1',role:'TECHNICIAN'},'REPAIR'),e=>(e as {code:string}).code==='FORBIDDEN');
});
