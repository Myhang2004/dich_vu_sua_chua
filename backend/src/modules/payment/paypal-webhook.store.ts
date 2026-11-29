import type {PrismaClient} from '../../generated/prisma/client.js';
import {createPaypalWebhookService,type WebhookDependencies} from './paypal-webhook.service.js';

export function createStoredPaypalWebhook(prisma:PrismaClient,deps:Pick<WebhookDependencies,'assertEnabled'|'webhookId'|'verify'|'reconcile'>){
  const key=(providerEventId:string)=>({provider_environment_providerEventId:{provider:'PAYPAL' as const,environment:'SANDBOX' as const,providerEventId}});
  return createPaypalWebhookService({...deps,
    findEvent:id=>prisma.paymentWebhookEvent.findUnique({where:key(id)}),
    saveEvent:async e=>{try{return await prisma.paymentWebhookEvent.upsert({where:key(e.id),create:{providerEventId:e.id,eventType:e.type,resourceId:e.resourceId,payloadHash:e.hash,paymentTransactionId:e.paymentId,status:'VERIFIED',verificationStatus:'SUCCESS',verifiedAt:new Date()},update:{attempts:{increment:1}}});}catch(error){if((error as {code?:string}).code!=='P2002')throw error;return prisma.paymentWebhookEvent.findUniqueOrThrow({where:key(e.id)});}},
    findPayment:orderId=>prisma.paymentTransaction.findFirst({where:{paypalOrderId:orderId,provider:'PAYPAL',environment:'SANDBOX'}}),
    finish:async(id,status,code)=>{await prisma.paymentWebhookEvent.updateMany({where:{provider:'PAYPAL',environment:'SANDBOX',providerEventId:id,status:{notIn:['PROCESSED','IGNORED']}},data:{status,lastErrorCode:code??null,...(status==='PROCESSED'||status==='IGNORED'?{processedAt:new Date(),nextAttemptAt:null}:{nextAttemptAt:new Date(Date.now()+60000)})}});},
  });
}
