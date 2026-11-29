import {prisma} from '../../config/database.js';
import {processDispatch} from './assignment.service.js';
import {runAssignmentEmails} from './assignment-email.worker.js';
let active:Promise<void>|undefined;let activeEmail:Promise<void>|undefined;let timer:ReturnType<typeof setInterval>|undefined;
export async function runAssignmentSweep(now=new Date()){
  const candidates=await prisma.serviceRequest.findMany({where:{isTestRequest:false,serviceStatus:'WAITING_SERVICE',assignmentStatus:{in:['WAITING_PREFERRED','OPEN_FOR_CLAIM','AUTO_ASSIGNING']},OR:[{autoAssignAt:{lte:now}},{bookings:{some:{status:'PENDING',responseDeadlineAt:{lte:now}}}}]},select:{id:true,scheduleVersion:true},orderBy:{autoAssignAt:'asc'},take:100});
  for(const request of candidates){try{await processDispatch(String(request.id),request.scheduleVersion,now)}catch(error){console.error('Không thể xử lý phân công',{id:String(request.id),error})}}
}
export function startAssignmentWorker(){const tick=()=>{
  if(!active)active=runAssignmentSweep().catch(error=>console.error('Assignment worker',error)).finally(()=>{active=undefined});
  if(!activeEmail)activeEmail=runAssignmentEmails().catch(error=>console.error('Assignment email worker',error)).finally(()=>{activeEmail=undefined});
};tick();timer=setInterval(tick,30000);timer.unref()}
export async function stopAssignmentWorker(){if(timer)clearInterval(timer);await Promise.all([active,activeEmail])}
