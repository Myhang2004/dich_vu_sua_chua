// Independent DB integration tests. PayPal is a deterministic stub, NOT a real capture.
// Run only through the secret-input launcher. Does not load app/config or .env.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Prisma,PrismaClient} from '../generated/prisma/client.js';
import {PrismaMariaDb} from '@prisma/adapter-mariadb';
import {createPaypalInspectionService} from '../modules/payment/paypal-inspection.service.js';
import {assertNoPaypalConflict} from '../modules/payment/payment-foundation.service.js';
import type {PaypalGateway,PaypalOrder,PaypalCapture} from '../modules/payment/paypal-client.js';
import {createStoredPaypalWebhook} from '../modules/payment/paypal-webhook.store.js';
import {notifyAdminsOfSandboxPayment} from '../modules/payment/payment-admin-notification.js';

export async function runPaypalIntegration(password:string,webhookTests=false){
  const prisma=new PrismaClient({adapter:new PrismaMariaDb({host:'127.0.0.1',port:3308,user:'root',password,database:'fixlink_payment_test',connectionLimit:6}),log:[],errorFormat:'minimal'});
  const ids:bigint[]=[];const passed:string[]=[];let forceRollback=false;
  const verify=async(tx:Prisma.TransactionClient|PrismaClient)=>{const [r]=await tx.$queryRaw<Array<{port:bigint;db:string;dir:string}>>`SELECT @@port AS port,DATABASE() AS db,@@datadir AS dir`;assert.ok(r&&Number(r.port)===3308&&r.db==='fixlink_payment_test'&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/datn/.cache/mariadb-payment-3308/data/','Wrong test target');};
  const transaction=async<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>=>{for(let attempt=0;;attempt++){try{return await prisma.$transaction(async tx=>{await verify(tx);const result=await fn(tx);if(forceRollback&&(result as {status?:string})?.status==='COMPLETED'){forceRollback=false;throw Error('INJECTED_ROLLBACK');}return result;},{isolationLevel:'Serializable',maxWait:5000,timeout:5000});}catch(e){if((e as {code?:string}).code==='P2034'&&attempt<2)continue;throw e;}}};
  const check=(name:string)=>{passed.push(name);console.log('PASS '+name);};
  const orders=new Map<string,PaypalOrder>();let captureCalls=0,loseCaptureResponse=false;
  const gateway:PaypalGateway={
    async create(body){const b=body as PaypalOrder;const id='ORDER'+randomUUID().replaceAll('-','').slice(0,15).toUpperCase();const order={...b,id,status:'CREATED',links:[{rel:'approve',href:`https://www.sandbox.paypal.com/checkoutnow?token=${id}`}]} as PaypalOrder;orders.set(id,order);return structuredClone(order);},
    async order(id){return structuredClone(orders.get(id)!);},
    async capture(id){const o=orders.get(id)!;if(o.status!=='COMPLETED'){captureCalls++;o.status='COMPLETED';const unit=o.purchase_units![0]!;unit.payments={captures:[{id:'CAP'+id,status:'COMPLETED',final_capture:true,amount:unit.amount!}]};}if(loseCaptureResponse){loseCaptureResponse=false;throw Error('SIMULATED_LOST_RESPONSE');}return structuredClone(o);},
    async captureDetails(id){const o=[...orders.values()].find(o=>o.purchase_units![0]?.payments?.captures?.[0]?.id===id)!;return {...structuredClone(o.purchase_units![0]!.payments!.captures![0]!),supplementary_data:{related_ids:{order_id:o.id}}} as PaypalCapture;},
  };
  const service=createPaypalInspectionService({enabled:()=>true,nodeEnvironment:()=> 'test',transaction,gateway,merchantId:'MERCHANT123',webUrl:'http://127.0.0.1:5174',assertConfigured:()=>{},...(webhookTests?{onPaid:notifyAdminsOfSandboxPayment}:{})});
  try{
    await verify(prisma);
    const seed=await prisma.serviceRequest.findFirstOrThrow({select:{customerId:true,deviceTypeId:true,problemTypeId:true}});
    const identity={userId:String(seed.customerId),role:'CUSTOMER'};
    const fixture=async()=>transaction(async tx=>{const r=await tx.serviceRequest.create({data:{code:'PP6-'+randomUUID().slice(0,20),customerId:seed.customerId,deviceTypeId:seed.deviceTypeId,problemTypeId:seed.problemTypeId,title:'Sandbox integration fixture',description:'Synthetic test only',status:'REPAIR_DECLINED',serviceStatus:'REPAIR_DECLINED',preferredStartAt:new Date(),preferredEndAt:new Date(Date.now()+3600000),estimatedDurationMinutes:60,inspectionFee:70000,inspectionAmountDue:70000,inspectionPaymentStatus:'UNPAID',contactName:'Sandbox fixture',contactPhone:'0000000000',addressLine:'Synthetic test address',city:'Test',latitude:0,longitude:0}});ids.push(r.id);return r;});
    const r=await fixture();
    const created=await service.create(r.id,identity);
    assert.equal(created.amountUsd,'2.80');assert.equal(created.amountVnd,'70000');check('Create uses DB VND and fixed USD conversion');
    const resumed=await service.create(r.id,identity);assert.equal(created.orderId,resumed.orderId);check('Repeated create reuses the same order');
    await assert.rejects(service.create(r.id,{...identity,userId:'0'}));check('Other customer cannot create or read payment');
    await assert.rejects(service.capture(created.id,{...identity,userId:'0'}));
    const unapproved=await service.capture(created.id,identity);assert.equal(unapproved.paid,false);assert.equal((await prisma.serviceRequest.findUniqueOrThrow({where:{id:r.id}})).inspectionPaymentStatus,'UNPAID');check('Unapproved order stays UNPAID');
    await transaction(async tx=>{await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id=${r.id} FOR UPDATE`);await assert.rejects(assertNoPaypalConflict(tx,r.id,'INSPECTION',true));});check('Active PayPal blocks legacy cash/bank guard');
    orders.get(created.orderId!)!.status='APPROVED';loseCaptureResponse=true;
    await assert.rejects(service.capture(created.id,identity));assert.equal((await prisma.serviceRequest.findUniqueOrThrow({where:{id:r.id}})).inspectionPaymentStatus,'UNPAID');check('Lost capture response never marks PAID prematurely');
    const retried=await service.capture(created.id,identity);assert.equal(retried.paid,true);assert.equal(captureCalls,1);check('Retry reconciles completed capture without collecting twice');
    const paidRequest=await prisma.serviceRequest.findUniqueOrThrow({where:{id:r.id}});assert.equal(paidRequest.inspectionPaymentStatus,'PAID');assert.equal(paidRequest.status,'CLOSED');assert.equal(paidRequest.serviceStatus,'CLOSED');assert.equal(paidRequest.inspectionPaymentMethod,'PAYPAL_SANDBOX');check('Verified stub capture atomically writes PAID and CLOSED');
    const replay=await Promise.all(Array.from({length:4},()=>service.capture(created.id,identity)));assert.ok(replay.every(p=>p.paid));assert.equal(await prisma.paymentTransactionEvent.count({where:{paymentTransactionId:created.id,type:'SANDBOX_CAPTURE_VERIFIED'}}),1);assert.equal(await prisma.serviceRequestStatusHistory.count({where:{serviceRequestId:r.id,action:'INSPECTION_PAYPAL_SANDBOX_PAID'}}),1);check('Concurrent capture replays create one receipt/history');
    await assert.rejects(service.create(r.id,identity));check('Paid request cannot be collected again');
    const r2=await fixture(),c2=await service.create(r2.id,identity);orders.get(c2.orderId!)!.status='APPROVED';forceRollback=true;
    await assert.rejects(service.capture(c2.id,identity));assert.equal((await prisma.serviceRequest.findUniqueOrThrow({where:{id:r2.id}})).inspectionPaymentStatus,'UNPAID');assert.equal(await prisma.paymentTransactionEvent.count({where:{paymentTransactionId:c2.id,type:'SANDBOX_CAPTURE_VERIFIED'}}),0);check('Injected DB failure rolls back PAID and audit together');
    assert.equal((await service.capture(c2.id,identity)).paid,true);check('Retry after DB rollback verifies existing capture');
    const r3=await fixture();await transaction(async tx=>{await tx.serviceRequest.update({where:{id:r3.id},data:{status:'CLOSED',inspectionPaymentStatus:'PAID',inspectionPaymentMethod:'CASH'}})});await assert.rejects(service.create(r3.id,identity));check('Cash-first payment blocks PayPal');
    if(webhookTests){
      const r4=await fixture(),c4=await service.create(r4.id,identity);orders.get(c4.orderId!)!.status='APPROVED';
      const headers={'paypal-auth-algo':'SHA256withRSA','paypal-cert-url':'https://api.sandbox.paypal.com/v1/notifications/certs/TEST','paypal-transmission-id':'unit','paypal-transmission-sig':'stub','paypal-transmission-time':new Date().toISOString()};
      const receive=createStoredPaypalWebhook(prisma,{assertEnabled:()=>{},webhookId:'STUB',verify:async()=>true,reconcile:(p,captureId)=>service.capture(p.id,{userId:String(p.initiatedByUserId),role:'CUSTOMER'},captureId)});
      const approved={id:'WH-'+randomUUID(),event_type:'CHECKOUT.ORDER.APPROVED',resource:{id:c4.orderId!}};
      await Promise.all([receive(approved,headers),service.capture(c4.id,identity)]);
      const paid=await prisma.paymentTransaction.findUniqueOrThrow({where:{id:c4.id}});
      assert.equal(paid.status,'COMPLETED');assert.equal((await prisma.serviceRequest.findUniqueOrThrow({where:{id:r4.id}})).inspectionPaymentStatus,'PAID');check('Webhook and browser race records one verified PAID');
      const completed={id:'WH-'+randomUUID(),event_type:'PAYMENT.CAPTURE.COMPLETED',resource:{id:paid.paypalCaptureId!,supplementary_data:{related_ids:{order_id:c4.orderId!}}}};
      await Promise.all(Array.from({length:4},()=>receive(completed,headers)));
      assert.equal(await prisma.paymentWebhookEvent.count({where:{paymentTransactionId:c4.id,status:'PROCESSED'}}),2);
      assert.equal(await prisma.paymentTransactionEvent.count({where:{paymentTransactionId:c4.id,type:'SANDBOX_CAPTURE_VERIFIED'}}),1);check('Concurrent duplicate webhooks produce one payment audit');
      const admins=await prisma.user.count({where:{role:'ADMIN',status:'ACTIVE'}});
      assert.equal(await prisma.dispatchNotification.count({where:{serviceRequestId:r4.id,title:'Đã thanh toán · PayPal Sandbox'}}),admins);check('Each active Admin receives one Sandbox notification');
      const wrong={...completed,id:'WH-'+randomUUID(),resource:{...completed.resource,id:'WRONGCAPTURE123'}};
      await assert.rejects(receive(wrong,headers));assert.equal((await prisma.paymentWebhookEvent.findFirstOrThrow({where:{providerEventId:wrong.id}})).status,'RETRY');check('Wrong capture is rejected without changing paid receipt');
    }
    return {passed:passed.length,paypal:'STUB_ONLY',realPaypalCaptureCompleted:false,webhookDatabaseTests:webhookTests};
  }finally{
    if(ids.length)await transaction(async tx=>{await verify(tx);const payments=await tx.paymentTransaction.findMany({where:{serviceRequestId:{in:ids}},select:{id:true}});await tx.paymentWebhookEvent.deleteMany({where:{paymentTransactionId:{in:payments.map(p=>p.id)}}});await tx.paymentTransactionEvent.deleteMany({where:{paymentTransactionId:{in:payments.map(p=>p.id)}}});await tx.paymentTransaction.deleteMany({where:{serviceRequestId:{in:ids}}});await tx.serviceRequestStatusHistory.deleteMany({where:{serviceRequestId:{in:ids}}});await tx.serviceRequest.deleteMany({where:{id:{in:ids}}});});
    await prisma.$disconnect();
  }
}
