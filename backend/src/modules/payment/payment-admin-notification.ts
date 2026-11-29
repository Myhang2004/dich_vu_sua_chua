import {Prisma,type PaymentTransaction} from '../../generated/prisma/client.js';
// Called within the existing service-request lock and capture commit, once only.
export async function notifyAdminsOfSandboxPayment(tx:Prisma.TransactionClient,payment:PaymentTransaction){
  await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id=${payment.serviceRequestId} FOR UPDATE`);
  const deduplicationKey=`admin-notice:${payment.id}`;
  if(await tx.paymentTransactionEvent.findUnique({where:{deduplicationKey}}))return;
  const admins=await tx.user.findMany({where:{role:'ADMIN',status:'ACTIVE'},select:{id:true}});
  const request=await tx.serviceRequest.findUniqueOrThrow({where:{id:payment.serviceRequestId},select:{code:true}});
  const title='Đã thanh toán · PayPal Sandbox';
  const body=`Yêu cầu ${request.code}: đã xác minh ${payment.amountVnd.toFixed(0)} VND (${payment.amountUsd.toFixed(2)} USD) tiền ${payment.purpose==='INSPECTION'?'kiểm tra':'sửa chữa'}. Thanh toán thử, không phải tiền thật.`;
  // Recognize notices created before the audit marker was introduced.
  const existing=await tx.dispatchNotification.findMany({where:{serviceRequestId:payment.serviceRequestId,title,body},select:{userId:true}});
  const recipients=new Set(existing.map(n=>String(n.userId)));
  const missing=admins.filter(a=>!recipients.has(String(a.id)));
  if(missing.length)await tx.dispatchNotification.createMany({data:missing.map(admin=>({userId:admin.id,serviceRequestId:payment.serviceRequestId,title,body,emailPending:false}))});
  if(admins.length)await tx.paymentTransactionEvent.create({data:{paymentTransactionId:payment.id,type:'SANDBOX_ADMIN_NOTIFIED',deduplicationKey,metadata:{environment:'SANDBOX'}}});
}
