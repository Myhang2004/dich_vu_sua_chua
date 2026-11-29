// Real isolated DB, deterministic PayPal stub. No .env import and no migration.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Prisma,PrismaClient,type ServiceRequest} from '../generated/prisma/client.js';
import {PrismaMariaDb} from '@prisma/adapter-mariadb';
import {issueReviewVoucher} from '../modules/payment/review-voucher.service.js';
import {chooseVoucher,voucherPrice,bindVoucherPayment,consumeVoucher} from '../modules/payment/voucher-checkout.service.js';
import {createPaypalInspectionService} from '../modules/payment/paypal-inspection.service.js';
import type {PaypalOrder,PaypalGateway} from '../modules/payment/paypal-client.js';
export async function runVoucherCheckoutIntegration(password:string,purpose:'INSPECTION'|'REPAIR'='INSPECTION'){
 const prisma=new PrismaClient({adapter:new PrismaMariaDb({host:'127.0.0.1',port:3308,user:'root',password,database:'fixlink_payment_test',connectionLimit:6}),log:[],errorFormat:'minimal'});
 const ids:bigint[]=[];let passed=0,rollbackPaid=false;const pass=(name:string)=>{passed++;console.log('PASS '+name);};
 const transaction=async<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>=>{for(let attempt=0;;attempt++){try{return await prisma.$transaction(async tx=>{const [r]=await tx.$queryRaw<Array<{port:bigint;db:string;dir:string}>>`SELECT @@port AS port,DATABASE() AS db,@@datadir AS dir`;assert.ok(r&&Number(r.port)===3308&&r.db==='fixlink_payment_test'&&r.dir.replaceAll('\\','/').toLowerCase()==='d:/datn/.cache/mariadb-payment-3308/data/');const value=await fn(tx);if(rollbackPaid&&(value as {status?:string})?.status==='COMPLETED'){rollbackPaid=false;throw Error('INJECTED_ROLLBACK');}return value;},{isolationLevel:'Serializable',timeout:10000,maxWait:5000});}catch(e){if((e as {code?:string}).code==='P2034'&&attempt<2)continue;throw e;}}};
 const locked=async<T>(id:bigint,fn:(tx:Prisma.TransactionClient,request:ServiceRequest)=>Promise<T>)=>transaction(async tx=>{await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id=${id} FOR UPDATE`);return fn(tx,await tx.serviceRequest.findUniqueOrThrow({where:{id}}));});
 const orders=new Map<string,PaypalOrder>();let loseResponse=false,captures=0;
 const gateway:PaypalGateway={
  async create(body){const order={...(body as PaypalOrder),id:'ORDER'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase(),status:'CREATED'};orders.set(order.id,order);return structuredClone(order);},
  async order(id){return structuredClone(orders.get(id)!);},
  async capture(id){const o=orders.get(id)!;if(o.status!=='COMPLETED'){captures++;o.status='COMPLETED';const unit=o.purchase_units![0]!;unit.payments={captures:[{id:'CAP'+id,status:'COMPLETED',final_capture:true,amount:unit.amount!}]};}if(loseResponse){loseResponse=false;throw Error('LOST_RESPONSE');}return structuredClone(o);},
  async captureDetails(id){const o=[...orders.values()].find(o=>o.purchase_units![0]?.payments?.captures?.[0]?.id===id)!;return {...structuredClone(o.purchase_units![0]!.payments!.captures![0]!),supplementary_data:{related_ids:{order_id:o.id}}};},
 };
 const service=createPaypalInspectionService({enabled:()=>true,nodeEnvironment:()=> 'test',assertConfigured:()=>{},transaction,gateway,merchantId:'MERCHANT123',webUrl:'http://127.0.0.1:5174',paymentAmount:async(tx,r,p,g)=>(await voucherPrice(tx,r,p,g,true)).net,onPrepared:async(tx,p)=>bindVoucherPayment(tx,p.serviceRequestId,p.purpose,p.id,true),onPaid:async(tx,p)=>consumeVoucher(tx,p.serviceRequestId,p.purpose,true,p.id)});
 try{
  // The transaction wrapper verifies the exact target before every mutation.
  const [seed,technician]=await Promise.all([prisma.serviceRequest.findFirstOrThrow({select:{customerId:true,deviceTypeId:true,problemTypeId:true}}),prisma.technicianProfile.findFirstOrThrow({select:{id:true,userId:true}})]);
  const fixture=async(createdAt=new Date())=>transaction(async tx=>{const r=await tx.serviceRequest.create({data:{code:'VC-'+randomUUID().slice(0,24),customerId:seed.customerId,deviceTypeId:seed.deviceTypeId,problemTypeId:seed.problemTypeId,assignedTechnicianUserId:technician.userId,title:'Voucher synthetic fixture',description:'Synthetic test only',status:'REPAIR_DECLINED',serviceStatus:'REPAIR_DECLINED',preferredStartAt:createdAt,preferredEndAt:new Date(createdAt.getTime()+3600000),estimatedDurationMinutes:60,inspectionFee:80000,inspectionAmountDue:80000,inspectionPaymentStatus:'UNPAID',contactName:'Test',contactPhone:'0000000000',addressLine:'Test',city:'Test',latitude:0,longitude:0,createdAt}});ids.push(r.id);return r;});
  const source=await fixture();
  const voucher=await locked(source.id,async(tx,r)=>{await tx.serviceRequest.update({where:{id:r.id},data:{status:'CLOSED',inspectionPaymentStatus:'PAID'}});const review=await tx.review.create({data:{serviceRequestId:r.id,customerId:r.customerId,technicianUserId:technician.userId,rating:1}});return (await issueReviewVoucher(tx,true,review))!;});
  assert.equal(voucher.percent,10);pass('One-star review earns the same 10% reward');
  const later=new Date(Math.max(Date.now(),voucher.issued_at.getTime()+10));const request=await fixture(later),other=await fixture(later);
  if(purpose==='REPAIR'){
    for(const item of [request,other])await locked(item.id,async(tx,r)=>{
      await tx.serviceRequest.update({where:{id:r.id},data:{status:'COMPLETED',serviceStatus:'COMPLETED',repairAmountDue:330000,repairPaymentStatus:'UNPAID'}});
      await tx.repairCompletion.create({data:{serviceRequestId:r.id,technicianId:technician.id,workPerformed:'Synthetic repair',technicianCompletedAt:new Date(),customerConfirmedAt:item.id===request.id?null:new Date()}});
    });
    await assert.rejects(service.create(request.id,{userId:String(seed.customerId),role:'CUSTOMER'},'REPAIR'));
    await locked(request.id,async tx=>{await tx.repairCompletion.update({where:{serviceRequestId:request.id},data:{customerConfirmedAt:new Date()}});});
    pass('Repair PayPal is blocked until customer confirms completion');
  }
  const expectedNet=purpose==='REPAIR'?'322000':'72000',expectedUsd=purpose==='REPAIR'?'12.88':'2.88';
  await assert.rejects(locked(source.id,(tx,r)=>chooseVoucher(tx,r,purpose,voucher.id)));pass('Source request cannot use its own reward');
  await locked(request.id,(tx,r)=>chooseVoucher(tx,r,purpose,voucher.id));
  let price=await locked(request.id,(tx,r)=>voucherPrice(tx,r,purpose,(purpose==='REPAIR'?r.repairAmountDue:r.inspectionAmountDue)!,true));assert.equal(price.net.toFixed(0),expectedNet);assert.equal(price.discount.toFixed(0),'8000');pass(`Selection validates net ${expectedNet} VND with 8000 VND discount`);
  await assert.rejects(locked(other.id,(tx,r)=>chooseVoucher(tx,r,purpose,voucher.id)));pass('Same voucher cannot reserve two requests');
  await locked(request.id,(tx,r)=>chooseVoucher(tx,r,purpose,null));await locked(request.id,(tx,r)=>chooseVoucher(tx,r,purpose,voucher.id));pass('Before payment starts, selection can be removed and reselected');
  const identity={userId:String(seed.customerId),role:'CUSTOMER'};const payment=await service.create(request.id,identity,purpose);assert.equal(payment.amountVnd,expectedNet);assert.equal(payment.amountUsd,expectedUsd);pass(`PayPal preparation uses net VND and ${expectedUsd} USD`);
  await assert.rejects(locked(request.id,(tx,r)=>chooseVoucher(tx,r,purpose,null)));pass('Existing PayPal order freezes voucher and price');
  orders.get(payment.orderId!)!.status='APPROVED';loseResponse=true;
  await assert.rejects(service.capture(payment.id,identity));
  const states=async()=>transaction(async tx=>(await tx.$queryRaw<Array<{status:string}>>`SELECT status FROM review_vouchers WHERE id=${voucher.id}`)[0]!.status);
  assert.equal(await states(),'RESERVED');assert.equal((await prisma.serviceRequest.findUniqueOrThrow({where:{id:request.id}}))[purpose==='REPAIR'?'repairPaymentStatus':'inspectionPaymentStatus'],'UNPAID');pass('Lost response keeps voucher RESERVED and request UNPAID');
  rollbackPaid=true;await assert.rejects(service.capture(payment.id,identity));assert.equal(await states(),'RESERVED');assert.equal((await prisma.serviceRequest.findUniqueOrThrow({where:{id:request.id}}))[purpose==='REPAIR'?'repairPaymentStatus':'inspectionPaymentStatus'],'UNPAID');pass('Injected DB failure rolls voucher and PAID back together');
  assert.equal((await service.capture(payment.id,identity)).paid,true);assert.equal(await states(),'USED');assert.equal(captures,1);pass('Retry verifies one capture and atomically consumes voucher');
  await Promise.all(Array.from({length:4},()=>service.capture(payment.id,identity)));assert.equal(await prisma.paymentTransactionEvent.count({where:{paymentTransactionId:payment.id,type:'SANDBOX_CAPTURE_VERIFIED'}}),1);pass('Concurrent completed callbacks do not collect or consume twice');
  const finalRequest=await prisma.serviceRequest.findUniqueOrThrow({where:{id:request.id}});
  assert.equal(finalRequest.status,purpose==='REPAIR'?'COMPLETED':'CLOSED');
  if(purpose==='REPAIR'){assert.equal(finalRequest.repairPaymentMethod,'PAYPAL_SANDBOX');assert.equal(finalRequest.inspectionPaymentStatus,'UNPAID');}
  pass('Correct payment column and request lifecycle preserved');
  price=await locked(request.id,(tx,r)=>voucherPrice(tx,r,purpose,(purpose==='REPAIR'?r.repairAmountDue:r.inspectionAmountDue)!,true));assert.equal(price.net.toFixed(0),expectedNet);pass('Paid receipt retains gross/discount/net snapshot');
  // Additional isolated voucher to verify the shared manual-payment consumption path.
  const source2=await fixture();const v2=await locked(source2.id,async(tx,r)=>{const review=await tx.review.create({data:{serviceRequestId:r.id,customerId:r.customerId,technicianUserId:technician.userId,rating:5}});return (await issueReviewVoucher(tx,true,review))!;});
  const cash=await fixture(new Date(Math.max(Date.now(),v2.issued_at.getTime()+10)));await locked(cash.id,(tx,r)=>chooseVoucher(tx,r,'INSPECTION',v2.id));await locked(cash.id,async(tx,r)=>{const p=await voucherPrice(tx,r,'INSPECTION',r.inspectionAmountDue!,true);assert.equal(p.net.toFixed(0),'72000');await tx.serviceRequest.update({where:{id:r.id},data:{status:'CLOSED',inspectionPaymentStatus:'PAID',inspectionPaymentMethod:'CASH'}});await consumeVoucher(tx,r.id,'INSPECTION',true);});pass('Shared cash/bank helper consumes a non-PayPal reservation');
  return {success:true,passed,purpose,port:3308,database:'fixlink_payment_test',paypal:'STUB_ONLY',realPaypalCaptureCompleted:false};
 }finally{
  if(ids.length)await transaction(async tx=>{await tx.$executeRaw(Prisma.sql`DELETE FROM voucher_redemptions WHERE service_request_id IN (${Prisma.join(ids)})`);await tx.$executeRaw(Prisma.sql`DELETE FROM review_vouchers WHERE source_service_request_id IN (${Prisma.join(ids)})`);const payments=await tx.paymentTransaction.findMany({where:{serviceRequestId:{in:ids}},select:{id:true}});await tx.paymentTransactionEvent.deleteMany({where:{paymentTransactionId:{in:payments.map(p=>p.id)}}});await tx.paymentTransaction.deleteMany({where:{serviceRequestId:{in:ids}}});await tx.serviceRequestStatusHistory.deleteMany({where:{serviceRequestId:{in:ids}}});await tx.review.deleteMany({where:{serviceRequestId:{in:ids}}});await tx.repairCompletion.deleteMany({where:{serviceRequestId:{in:ids}}});await tx.serviceRequest.deleteMany({where:{id:{in:ids}}});});
  await prisma.$disconnect();
 }
}
