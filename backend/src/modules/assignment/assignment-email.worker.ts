import {prisma} from '../../config/database.js';
import {assignmentEmailConfigured,sendAssignmentEmail} from '../../shared/email/booking-email.js';

type EmailSender=typeof sendAssignmentEmail;
// Single-row delivery also allows integration tests to simulate SMTP without sending mail.
export async function deliverAssignmentEmail(id:bigint,send:EmailSender=sendAssignmentEmail){
  const now=new Date();
  const notice=await prisma.dispatchNotification.findUnique({where:{id}});
  if(!notice)return;
  const claimed=await prisma.dispatchNotification.updateMany({where:{id,emailPending:true,OR:[{emailNextAttemptAt:null},{emailNextAttemptAt:{lte:now}}]},data:{emailNextAttemptAt:new Date(Date.now()+300000),emailAttempts:{increment:1}}});
  if(!claimed.count)return;
  try{
    const user=await prisma.user.findUnique({where:{id:notice.userId},select:{email:true,fullName:true}});
    if(!user)throw new Error('Không tìm thấy người nhận');
    await send({email:user.email,name:user.fullName,title:notice.title,body:notice.body,notificationId:String(notice.id)});
    await prisma.dispatchNotification.update({where:{id},data:{emailPending:false,emailSentAt:new Date(),emailNextAttemptAt:null}});
  }catch(error){
    console.error('Không thể gửi email phân công; sẽ thử lại',{notificationId:String(id),error});
    await prisma.dispatchNotification.updateMany({where:{id,emailPending:true},data:{emailNextAttemptAt:new Date(Date.now()+Math.min(3600000,60000*2**Math.min(notice.emailAttempts,6)))}});
  }
}
// Claim a short lease before SMTP so concurrent server workers do not send together.
export async function runAssignmentEmails(){
  if(!assignmentEmailConfigured())return;
  const now=new Date();
  const due={emailPending:true,OR:[{emailNextAttemptAt:null},{emailNextAttemptAt:{lte:now}}]};
  const notices=await prisma.dispatchNotification.findMany({where:due,orderBy:{id:'asc'},take:20});
  for(const notice of notices)await deliverAssignmentEmail(notice.id);
}
