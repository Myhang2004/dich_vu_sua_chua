import {Prisma,type PaymentTransaction,type PaymentPurpose} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
import {createPaymentFoundation,type FoundationDependencies} from './payment-foundation.service.js';
import {payableAmount,sandboxUsd} from './payment-rules.js';
import {approvalLink,type PaypalGateway,type PaypalOrder,type PaypalCapture} from './paypal-client.js';

type Identity={userId:string;role:string};
export interface PaypalDependencies extends FoundationDependencies {
  gateway:PaypalGateway;merchantId:string;webUrl:string;assertConfigured:()=>void;
  onPaid?:(tx:Prisma.TransactionClient,payment:PaymentTransaction)=>Promise<void>;
}
const fail=()=>{throw new AppError(409,'PAYPAL_VERIFICATION_FAILED','Giao dịch chưa khớp thông tin đã chốt. Chưa ghi nhận thanh toán; cần kiểm tra lại.');};
export function verifyPaypalOrder(order:PaypalOrder,payment:PaymentTransaction,merchant:string){
  const unit=order.purchase_units?.[0];
  if(order.id!==payment.paypalOrderId||order.intent!=='CAPTURE'||order.purchase_units?.length!==1||!unit||unit.reference_id!==payment.id||unit.custom_id!==payment.id||unit.invoice_id!==`FL-SB-${payment.id}`||unit.payee?.merchant_id!==merchant||unit.amount?.currency_code!=='USD'||!/^\d+\.\d{2}$/.test(unit.amount.value)||!new Prisma.Decimal(unit.amount.value).equals(payment.amountUsd))fail();
  return unit!;
}
export function verifyPaypalCapture(order:PaypalOrder,capture:PaypalCapture,payment:PaymentTransaction,merchant:string){
  const unit=verifyPaypalOrder(order,payment,merchant);
  const listed=unit.payments?.captures;
  if(order.status!=='COMPLETED'||listed?.length!==1||listed[0]?.id!==capture.id||listed[0]?.status!=='COMPLETED'||capture.status!=='COMPLETED'||capture.final_capture!==true||capture.supplementary_data?.related_ids?.order_id!==payment.paypalOrderId||capture.amount?.currency_code!=='USD'||!/^\d+\.\d{2}$/.test(capture.amount.value)||!new Prisma.Decimal(capture.amount.value).equals(payment.amountUsd)||!capture.id||!new Prisma.Decimal(listed[0].amount.value).equals(payment.amountUsd)||listed[0].amount.currency_code!=='USD')fail();
}
export function createPaypalInspectionService(deps:PaypalDependencies){
  const foundation=createPaymentFoundation(deps);
  const dto=(p:PaymentTransaction)=>({id:p.id,requestId:String(p.serviceRequestId),purpose:p.purpose,status:p.status,environment:p.environment,amountVnd:p.amountVnd.toFixed(0),amountUsd:p.amountUsd.toFixed(2),exchangeRate:p.exchangeRate.toFixed(0),currency:p.currency,orderId:p.paypalOrderId,paid:p.status==='COMPLETED'});
  function gate(identity:Identity){deps.assertConfigured();if(identity.role!=='CUSTOMER')throw new AppError(403,'FORBIDDEN','Chỉ khách hàng được thanh toán');}
  async function locked<T>(requestId:bigint,identity:Identity,fn:(tx:Prisma.TransactionClient)=>Promise<T>){
    gate(identity);
    return deps.transaction(async tx=>{
      await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id=${requestId} FOR UPDATE`);
      const request=await tx.serviceRequest.findUnique({where:{id:requestId}});
      if(!request||request.customerId!==BigInt(identity.userId)||request.isTestRequest)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
      return fn(tx);
    });
  }
  async function paymentById(id:string,identity:Identity){
    gate(identity);
    return deps.transaction(async tx=>{const p=await tx.paymentTransaction.findUnique({where:{id}});if(!p||p.initiatedByUserId!==BigInt(identity.userId)||!['INSPECTION','REPAIR'].includes(p.purpose)||p.environment!=='SANDBOX')throw new AppError(404,'PAYMENT_NOT_FOUND','Không tìm thấy giao dịch');return p;});
  }
  async function assertRepairConfirmed(tx:Prisma.TransactionClient,requestId:bigint){
    const completion=await tx.repairCompletion.findUnique({where:{serviceRequestId:requestId},select:{customerConfirmedAt:true}});
    if(!completion?.customerConfirmedAt)throw new AppError(409,'CUSTOMER_COMPLETION_REQUIRED','Khách hàng cần xác nhận hoàn tất sửa chữa trước khi thanh toán');
  }
  async function assertDue(tx:Prisma.TransactionClient,p:PaymentTransaction){
    const request=await tx.serviceRequest.findUniqueOrThrow({where:{id:p.serviceRequestId}});
    const gross=payableAmount(request,p.purpose);
    if(p.purpose==='REPAIR')await assertRepairConfirmed(tx,p.serviceRequestId);
    const amount=deps.paymentAmount?await deps.paymentAmount(tx,request,p.purpose,gross):gross;
    if(!amount.equals(p.amountVnd)||!sandboxUsd(amount).equals(p.amountUsd)||p.currency!=='USD'||!p.exchangeRate.equals(25000))fail();
    const bank=await tx.inspectionBankTransfer.findUnique({where:{serviceRequestId:p.serviceRequestId}});
    if(bank&&['PENDING','CONFIRMED'].includes(bank.status))throw new AppError(409,'BANK_PAYMENT_CONFLICT','Khoản chuyển khoản đang chờ đối chiếu hoặc đã xác nhận');
    return request;
  }
  async function external<T>(p:PaymentTransaction,identity:Identity,operation:string,call:()=>Promise<T>):Promise<T>{
    try{return await call();}catch(error){
      // No raw provider response, payer data, token or credential is persisted.
      await locked(p.serviceRequestId,identity,async tx=>{
        const current=await tx.paymentTransaction.findUniqueOrThrow({where:{id:p.id}});
        if(current.status==='COMPLETED')return;
        await tx.paymentTransaction.update({where:{id:p.id},data:{lastErrorCode:'PAYPAL_NETWORK_OR_API_ERROR'}});
        const key=`network:${operation}:${p.id}`;
        await tx.paymentTransactionEvent.upsert({where:{deduplicationKey:key},create:{paymentTransactionId:p.id,type:'SANDBOX_API_UNCERTAIN',deduplicationKey:key,metadata:{operation,code:'PAYPAL_NETWORK_OR_API_ERROR'}},update:{}});
      });
      throw error;
    }
  }
  async function mark(p:PaymentTransaction,status:'CREATING'|'CREATED'|'CAPTURING',identity:Identity,orderId?:string){
    return locked(p.serviceRequestId,identity,async tx=>{
      const current=await tx.paymentTransaction.findUniqueOrThrow({where:{id:p.id}});
      if(current.status==='COMPLETED')return current;
      if(!['PREPARED','CREATING','CREATED','CAPTURING','PENDING','RECONCILING'].includes(current.status))fail();
      await assertDue(tx,current);
      if(orderId&&current.paypalOrderId&&orderId!==current.paypalOrderId)fail();
      // Never regress a capture already in flight when another create request finishes.
      if(status==='CREATED'&&['CAPTURING','PENDING','RECONCILING'].includes(current.status))return current;
      const updated=await tx.paymentTransaction.update({where:{id:p.id},data:{status,...(orderId?{paypalOrderId:orderId}:{})}});
      const key=`${status}:${p.id}`;
      await tx.paymentTransactionEvent.upsert({where:{deduplicationKey:key},create:{paymentTransactionId:p.id,type:`SANDBOX_${status}`,fromStatus:current.status,toStatus:status,deduplicationKey:key},update:{}});
      return updated;
    });
  }
  async function create(requestId:bigint,identity:Identity,purpose:PaymentPurpose='INSPECTION'){
    gate(identity);
    if(purpose!=='INSPECTION'&&purpose!=='REPAIR')fail();
    let payment=await locked(requestId,identity,async tx=>{if(purpose==='REPAIR')await assertRepairConfirmed(tx,requestId);return tx.paymentTransaction.findFirst({where:{serviceRequestId:requestId,purpose,activePaymentKey:{not:null}}});});
    payment??=await foundation.prepare(requestId,purpose,{...identity,role:'CUSTOMER'});
    if(payment.status==='COMPLETED')return {...dto(payment),approvalUrl:null};
    if(payment.paypalOrderId){
      const order=await external(payment,identity,'GET_ORDER',()=>deps.gateway.order(payment!.paypalOrderId!));verifyPaypalOrder(order,payment,deps.merchantId);
      return {...dto(payment),approvalUrl:approvalLink(order)};
    }
    // PayPal retains request IDs for a limited time. Never recreate an ambiguous old order.
    if(payment.status!=='PREPARED'&&Date.now()-payment.createdAt.getTime()>5*60*60*1000)throw new AppError(409,'PAYPAL_NEEDS_REVIEW','Giao dịch cũ cần kiểm tra trước khi thử lại');
    payment=await mark(payment,'CREATING',identity);
    const returnUrl=new URL(`/payments/paypal/${payment.id}`,deps.webUrl).href;
    const body={intent:'CAPTURE',purchase_units:[{reference_id:payment.id,custom_id:payment.id,invoice_id:`FL-SB-${payment.id}`,payee:{merchant_id:deps.merchantId},description:purpose==='REPAIR'?'FixLink Sandbox - repair payment (no real money)':'FixLink Sandbox - inspection fee (no real money)',amount:{currency_code:'USD',value:payment.amountUsd.toFixed(2)}}],payment_source:{paypal:{experience_context:{user_action:'PAY_NOW',shipping_preference:'NO_SHIPPING',return_url:returnUrl,cancel_url:returnUrl+'?cancelled=1'}}}};
    const order=await external(payment,identity,'CREATE',()=>deps.gateway.create(body,payment!.createRequestKey));
    if(!/^[A-Z0-9]{5,100}$/.test(order.id))fail();
    verifyPaypalOrder(order,{...payment,paypalOrderId:order.id},deps.merchantId);
    payment=await mark(payment,'CREATED',identity,order.id);
    return {...dto(payment),approvalUrl:approvalLink(order)};
  }
  async function capture(id:string,identity:Identity,expectedCaptureId?:string){
    let payment=await paymentById(id,identity);
    if(payment.status==='COMPLETED'){if(expectedCaptureId&&payment.paypalCaptureId!==expectedCaptureId)fail();return dto(payment);}
    if(!payment.paypalOrderId)throw new AppError(409,'PAYPAL_ORDER_NOT_READY','Chưa có PayPal Order để xác minh');
    payment=await mark(payment,'CAPTURING',identity);
    let order=await external(payment,identity,'GET_ORDER',()=>deps.gateway.order(payment.paypalOrderId!));
    verifyPaypalOrder(order,payment,deps.merchantId);
    if(order.status==='APPROVED')order=await external(payment,identity,'CAPTURE',()=>deps.gateway.capture(payment.paypalOrderId!,payment.captureRequestKey));
    if(order.status!=='COMPLETED')return {...dto(payment),approvalUrl:approvalLink(order)};
    const captureId=order.purchase_units?.[0]?.payments?.captures?.[0]?.id;
    if(!captureId)fail();
    const details=await external(payment,identity,'GET_CAPTURE',()=>deps.gateway.captureDetails(captureId!));
    verifyPaypalCapture(order,details,payment,deps.merchantId);
    if(expectedCaptureId&&details.id!==expectedCaptureId)fail();
    const paid=await locked(payment.serviceRequestId,identity,async tx=>{
      const current=await tx.paymentTransaction.findUniqueOrThrow({where:{id:payment.id}});
      if(current.status==='COMPLETED'){if(current.paypalCaptureId!==details.id)fail();return current;}
      await assertDue(tx,current);
      verifyPaypalCapture(order,details,current,deps.merchantId);
      const now=new Date();
      const updated=await tx.paymentTransaction.update({where:{id:current.id},data:{status:'COMPLETED',paypalCaptureId:details.id,verifiedAt:now,paidAt:now,activePaymentKey:null,lastErrorCode:null}});
      const repair=current.purpose==='REPAIR';
      await tx.serviceRequest.update({where:{id:current.serviceRequestId},data:repair?{repairPaymentStatus:'PAID',repairPaymentMethod:'PAYPAL_SANDBOX',repairPaidAt:now,repairCollectedBy:null,repairReceiptNote:`Sandbox capture ${details.id} (không phải tiền thật)`}:{status:'CLOSED',serviceStatus:'CLOSED',inspectionPaymentStatus:'PAID',inspectionPaymentMethod:'PAYPAL_SANDBOX',inspectionPaidAt:now,inspectionCollectedBy:null,inspectionReceiptNote:`Sandbox capture ${details.id} (không phải tiền thật)`,closedAt:now}});
      await tx.inspectionBankTransfer.updateMany({where:{serviceRequestId:current.serviceRequestId,status:{in:['READY','REJECTED']}},data:{status:'CANCELLED'}});
      await tx.paymentTransactionEvent.create({data:{paymentTransactionId:current.id,type:'SANDBOX_CAPTURE_VERIFIED',fromStatus:current.status,toStatus:'COMPLETED',deduplicationKey:`paid:${current.id}`,metadata:{environment:'SANDBOX',orderId:order.id,captureId:details.id,amountUsd:current.amountUsd.toFixed(2),merchantId:deps.merchantId}}});
      await tx.serviceRequestStatusHistory.create({data:{serviceRequestId:current.serviceRequestId,fromStatus:repair?'COMPLETED':'REPAIR_DECLINED',toStatus:repair?'COMPLETED':'CLOSED',action:repair?'REPAIR_PAYPAL_SANDBOX_PAID':'INSPECTION_PAYPAL_SANDBOX_PAID',changedByUserId:BigInt(identity.userId),note:'PayPal Sandbox đã xác minh; không phải tiền thật',metadata:{paymentTransactionId:current.id,environment:'SANDBOX',purpose:current.purpose,amountVnd:current.amountVnd.toFixed(0),captureId:details.id}}});
      await deps.onPaid?.(tx,current);
      return updated;
    });
    return dto(paid);
  }
  return {create,capture,status:async(id:string,identity:Identity)=>dto(await paymentById(id,identity))};
}
