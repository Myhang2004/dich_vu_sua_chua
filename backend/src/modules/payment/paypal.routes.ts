import {Router} from 'express';
import {z} from 'zod';
import {env} from '../../config/env.js';
import {prisma} from '../../config/database.js';
import {Prisma} from '../../generated/prisma/client.js';
import {authenticate,requireRole} from '../../middleware/authenticate.js';
import {AppError} from '../../shared/errors/app-error.js';
import {createPaypalClient} from './paypal-client.js';
import {createPaypalInspectionService} from './paypal-inspection.service.js';
import {payableAmount,sandboxUsd} from './payment-rules.js';
import {voucherRewardsEnabled} from './review-voucher.runtime.js';
import {voucherPrice,bindVoucherPayment,consumeVoucher} from './voucher-checkout.service.js';
import {sandboxPaymentTarget} from './sandbox-payment-policy.js';
import {createStoredPaypalWebhook} from './paypal-webhook.store.js';
import {notifyAdminsOfSandboxPayment} from './payment-admin-notification.js';
import {paypalWebhookEnabled} from './paypal-webhook-policy.js';

// Main DB requires a separate explicit opt-in; all feature flags default OFF.
export function assertPaypalTestConfiguration(){
  if(!env.PAYPAL_SANDBOX_ENABLED||!env.PAYMENT_FOUNDATION_ENABLED||env.PAYPAL_MODE!=='sandbox'||!sandboxPaymentTarget(env.DATABASE_URL,env.NODE_ENV,env.PAYMENT_MAIN_SANDBOX_ENABLED))throw new AppError(503,'PAYPAL_SANDBOX_DISABLED','PayPal Sandbox chưa được bật cho database này');
  if(!env.PAYPAL_CLIENT_ID||!env.PAYPAL_CLIENT_SECRET||!/^[A-Z0-9]{8,30}$/.test(env.PAYPAL_SANDBOX_MERCHANT_ID))throw new AppError(503,'PAYPAL_CONFIGURATION_MISSING','Cần cấu hình tài khoản Business Sandbox và Merchant ID trong môi trường test');
}
const gateway=createPaypalClient(env.PAYPAL_CLIENT_ID,env.PAYPAL_CLIENT_SECRET);
const webhookTestEnabled=()=>paypalWebhookEnabled(env);
const service=createPaypalInspectionService({
  enabled:()=>env.PAYMENT_FOUNDATION_ENABLED,nodeEnvironment:()=>env.NODE_ENV,
  gateway,merchantId:env.PAYPAL_SANDBOX_MERCHANT_ID,webUrl:env.WEB_APP_URL,assertConfigured:assertPaypalTestConfiguration,
  paymentAmount:async(tx,request,purpose,gross)=>(await voucherPrice(tx,request,purpose,gross,voucherRewardsEnabled())).net,
  onPrepared:async(tx,payment)=>bindVoucherPayment(tx,payment.serviceRequestId,payment.purpose,payment.id,voucherRewardsEnabled()),
  onPaid:async(tx,payment)=>{await consumeVoucher(tx,payment.serviceRequestId,payment.purpose,voucherRewardsEnabled(),payment.id);if(webhookTestEnabled())await notifyAdminsOfSandboxPayment(tx,payment);},
  transaction:async fn=>{for(let attempt=0;;attempt++){try{return await prisma.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,maxWait:5000,timeout:5000});}catch(error){if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2034'&&attempt<2)continue;throw error;}}},
});
export const paypalRouter=Router();
const receiveWebhook=createStoredPaypalWebhook(prisma,{
  assertEnabled:()=>{if(!webhookTestEnabled())throw new AppError(503,'PAYPAL_WEBHOOK_DISABLED','Webhook Sandbox chưa được bật cho database này');assertPaypalTestConfiguration();},
  webhookId:env.PAYPAL_SANDBOX_WEBHOOK_ID,
  verify:body=>gateway.verifyWebhook!(body),
  reconcile:async(p,captureId)=>{
    const result=await service.capture(p.id,{userId:String(p.initiatedByUserId),role:'CUSTOMER'},captureId);
    // A verified redelivery may repair a notice missed while notifications were OFF.
    // Never repeat the payment/voucher commit for an already completed transaction.
    if(result.paid)await prisma.$transaction(async tx=>{
      const payment=await tx.paymentTransaction.findUniqueOrThrow({where:{id:p.id}});
      if(payment.status==='COMPLETED'&&payment.environment==='SANDBOX'&&payment.verifiedAt&&payment.paypalCaptureId)
        await notifyAdminsOfSandboxPayment(tx,payment);
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted,maxWait:5000,timeout:5000});
    return result;
  },
});
// PayPal authenticates by signature, not a customer cookie/JWT.
paypalRouter.post('/webhook',async(req,res)=>{const headers:Record<string,string|undefined>={};for(const name of ['paypal-auth-algo','paypal-cert-url','paypal-transmission-id','paypal-transmission-sig','paypal-transmission-time'])headers[name]=req.get(name);res.json({success:true,data:await receiveWebhook(req.body,headers)});});
paypalRouter.use(authenticate,requireRole('CUSTOMER'));
const requestId=z.string().regex(/^[1-9]\d{0,18}$/);
const paymentId=z.uuid();
for(const [segment,purpose] of [['inspection','INSPECTION'],['repair','REPAIR']] as const){
paypalRouter.get(`/${segment}/:requestId`,async(req,res)=>{
  // Disabled instances do not access the new tables or change legacy behavior.
  if(!env.PAYPAL_SANDBOX_ENABLED){res.json({success:true,data:{enabled:false}});return;}
  assertPaypalTestConfiguration();
  const id=BigInt(requestId.parse(req.params.requestId));
  const request=await prisma.serviceRequest.findFirst({where:{id,customerId:BigInt(req.auth!.userId)}});
  if(!request)throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
  const existing=await prisma.paymentTransaction.findFirst({where:{serviceRequestId:id,purpose,OR:[{activePaymentKey:{not:null}},{status:'COMPLETED'}]},orderBy:{createdAt:'desc'},select:{id:true,status:true}});
  const due=purpose==='REPAIR'?request.status==='COMPLETED'&&request.repairPaymentStatus==='UNPAID':request.status==='REPAIR_DECLINED'&&request.inspectionPaymentStatus==='UNPAID';
  const gross=due?payableAmount(request,purpose):null;
  const amount=gross?(await voucherPrice(prisma,request,purpose,gross,voucherRewardsEnabled())).net:null;
  res.json({success:true,data:{enabled:true,purpose,amountVnd:amount?.toFixed(0),amountUsd:amount?sandboxUsd(amount).toFixed(2):null,exchangeRate:'25000',environment:'SANDBOX',transaction:existing}});
});
paypalRouter.post(`/${segment}/:requestId/orders`,async(req,res)=>{z.object({}).strict().parse(req.body??{});res.json({success:true,data:await service.create(BigInt(requestId.parse(req.params.requestId)),req.auth!,purpose)});});
}
paypalRouter.get('/transactions/:id',async(req,res)=>{res.json({success:true,data:await service.status(paymentId.parse(req.params.id),req.auth!)});});
paypalRouter.post('/transactions/:id/capture',async(req,res)=>{z.object({}).strict().parse(req.body??{});res.json({success:true,data:await service.capture(paymentId.parse(req.params.id),req.auth!)});});
