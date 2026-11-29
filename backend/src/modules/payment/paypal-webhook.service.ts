import {createHash} from 'node:crypto';
import {z} from 'zod';
import {AppError} from '../../shared/errors/app-error.js';

const eventSchema=z.object({id:z.string().min(1).max(150),event_type:z.string().min(1).max(100),resource:z.object({id:z.string().regex(/^[A-Z0-9]{5,100}$/),supplementary_data:z.object({related_ids:z.object({order_id:z.string().regex(/^[A-Z0-9]{5,100}$/).optional()}).optional()}).optional()}).passthrough()}).passthrough();
export interface WebhookRecord {status:string;payloadHash:string}
export interface WebhookPayment {id:string;initiatedByUserId:bigint;paypalOrderId:string|null;environment:string}
export interface WebhookDependencies {
  assertEnabled():void;
  webhookId:string;
  verify(body:unknown):Promise<boolean>;
  findEvent(id:string):Promise<WebhookRecord|null>;
  saveEvent(event:{id:string;type:string;resourceId:string;hash:string;paymentId:string|null}):Promise<WebhookRecord>;
  findPayment(orderId:string):Promise<WebhookPayment|null>;
  reconcile(payment:WebhookPayment,expectedCaptureId?:string):Promise<{paid:boolean}>;
  finish(id:string,status:'PROCESSED'|'IGNORED'|'RETRY',code?:string):Promise<void>;
}
// No caller-supplied URL is fetched. Verification goes only to PayPal Sandbox.
export function createPaypalWebhookService(deps:WebhookDependencies){
  return async function receive(body:unknown,headers:Record<string,string|undefined>):Promise<{received:boolean;paid?:boolean;duplicate?:boolean;ignored?:boolean}>{
    deps.assertEnabled(); // MUST precede new-table queries or provider calls.
    const signature:Record<string,string>={webhook_id:deps.webhookId};
    for(const [key,header] of Object.entries({auth_algo:'paypal-auth-algo',cert_url:'paypal-cert-url',transmission_id:'paypal-transmission-id',transmission_sig:'paypal-transmission-sig',transmission_time:'paypal-transmission-time'})){
      const value=headers[header];
      if(!value||value.length>4096)throw new AppError(400,'PAYPAL_WEBHOOK_HEADERS_INVALID','Thiếu thông tin xác minh webhook');
      signature[key]=value;
    }
    const cert=new URL(signature.cert_url!);
    if(cert.protocol!=='https:'||!['api.sandbox.paypal.com','api-m.sandbox.paypal.com'].includes(cert.hostname)||cert.username||cert.password||cert.port||!cert.pathname.startsWith('/v1/notifications/certs/'))throw new AppError(400,'PAYPAL_WEBHOOK_CERT_INVALID','Chứng thư Sandbox không hợp lệ');
    const event=eventSchema.parse(body);
    if(!await deps.verify({...signature,webhook_event:body}))throw new AppError(401,'PAYPAL_WEBHOOK_SIGNATURE_INVALID','Chữ ký PayPal không hợp lệ');
    const hash=createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const prior=await deps.findEvent(event.id);
    if(prior&&prior.payloadHash!==hash)throw new AppError(409,'PAYPAL_WEBHOOK_EVENT_CONFLICT','Nội dung sự kiện không khớp');
    if(prior?.status==='IGNORED')return {received:true,duplicate:true};
    const completed=event.event_type==='PAYMENT.CAPTURE.COMPLETED';
    const approved=event.event_type==='CHECKOUT.ORDER.APPROVED';
    const orderId=approved?event.resource.id:completed?event.resource.supplementary_data?.related_ids?.order_id:undefined;
    const payment=orderId?await deps.findPayment(orderId):null;
    const saved=await deps.saveEvent({id:event.id,type:event.event_type,resourceId:event.resource.id,hash,paymentId:payment?.id??null});
    if(saved.payloadHash!==hash)throw new AppError(409,'PAYPAL_WEBHOOK_EVENT_CONFLICT','Nội dung sự kiện không khớp');
    if(!approved&&!completed){await deps.finish(event.id,'IGNORED');return {received:true,ignored:true};}
    try{
      if(!payment||payment.environment!=='SANDBOX')throw new AppError(503,'PAYPAL_WEBHOOK_PAYMENT_NOT_READY','Chưa tìm thấy giao dịch Sandbox; sẽ thử lại');
      const result=await deps.reconcile(payment,completed?event.resource.id:undefined);
      if(!result.paid)throw new AppError(503,'PAYPAL_WEBHOOK_CAPTURE_PENDING','Capture chưa hoàn tất; sẽ thử lại');
      await deps.finish(event.id,'PROCESSED');
      return {received:true,paid:true,...(prior?.status==='PROCESSED'?{duplicate:true}:{})};
    }catch{
      await deps.finish(event.id,'RETRY','PAYPAL_WEBHOOK_RECONCILE_PENDING');
      // Non-2xx asks PayPal to redeliver. No raw payload or credentials in logs.
      throw new AppError(503,'PAYPAL_WEBHOOK_RETRY','Chưa xác minh xong thanh toán; cần gửi lại webhook');
    }
  };
}
