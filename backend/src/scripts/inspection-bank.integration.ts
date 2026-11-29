import assert from 'node:assert/strict';
process.env.DISABLE_EMAIL='true';process.env.INSPECTION_BANK_ENABLED='true';process.env.INSPECTION_BANK_BIN='970448';process.env.INSPECTION_BANK_NAME='TEST Liobank (OCB)';process.env.INSPECTION_BANK_ACCOUNT='0000000000';process.env.INSPECTION_BANK_HOLDER='TEST ONLY';
const [{app},{prisma},{env},{createAccessToken}]=await Promise.all([import('../app.js'),import('../config/database.js'),import('../config/env.js'),import('../shared/security/token.js')]);
const users:bigint[]=[],requests:bigint[]=[];let deviceId:bigint|undefined,problemId:bigint|undefined;let passed=0;
const check=(label:string,value:unknown)=>{assert.ok(value,label);passed++;console.log('PASS '+label)};
const server=app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const address=server.address();if(!address||typeof address==='string')throw new Error('No port');const base=`http://127.0.0.1:${address.port}${env.API_PREFIX}`;
async function user(role:'CUSTOMER'|'TECHNICIAN'|'ADMIN'){const u=await prisma.user.create({data:{fullName:'Bank test '+role,email:`bank-${role}-${Date.now()}-${Math.random()}@example.invalid`,passwordHash:'test-only',role}});users.push(u.id);return {id:u.id,token:createAccessToken({userId:String(u.id),role,tokenVersion:0})}}
async function api(path:string,token:string,body?:unknown){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {http:r.status,...await r.json() as any}}
try{
 const customer=await user('CUSTOMER'),stranger=await user('CUSTOMER'),tech=await user('TECHNICIAN'),admin=await user('ADMIN');
 const device=await prisma.deviceType.create({data:{name:'Bank test '+Date.now(),inspectionFee:70000}});deviceId=device.id;const problem=await prisma.problemType.create({data:{deviceTypeId:device.id,name:'Bank test',estimatedDurationMinutes:60}});problemId=problem.id;
 const fixture=async()=>{const r=await prisma.serviceRequest.create({data:{code:'BANK-'+Date.now()+'-'+requests.length,customerId:customer.id,assignedTechnicianUserId:tech.id,deviceTypeId:device.id,problemTypeId:problem.id,title:'Bank integration test',description:'Isolated fake payment test',status:'REPAIR_DECLINED',repairDeclinedReason:'Test decline',inspectionFee:70000,inspectionAmountDue:70000,inspectionPaymentStatus:'UNPAID',contactName:'Test',contactPhone:'0912345678',addressLine:'Test address',city:'Đà Nẵng',latitude:16.06,longitude:108.2,preferredStartAt:new Date(),preferredEndAt:new Date(Date.now()+3600000),estimatedDurationMinutes:60}});requests.push(r.id);return r};
 const path=(id:bigint)=>`/service-requests/${id}/quotations/inspection-payment/bank`;
 const cash=(id:bigint)=>api(`/service-requests/${id}/quotations/inspection-payment/cash`,tech.token,{confirmed:true,receiptNote:'Received cash in test only'});
 const r=await fixture(),p=path(r.id);
 check('foreign customer cannot view transfer',(await api(p,stranger.token)).http===404);
 check('technician cannot view bank account endpoint',(await api(p,tech.token)).http===403);
 env.INSPECTION_BANK_ENABLED=false;check('bank disabled blocks new payment QR',(await api(p,customer.token,{action:'INIT'})).http===409);env.INSPECTION_BANK_ENABLED=true;
 const init=await api(p,customer.token,{action:'INIT'});check('bank initializes fixed amount and Liobank BIN',init.http===200&&init.data.transfer.amount==='70000'&&init.data.transfer.bankBin==='970448');
 check('QR uses fake fixture account, fixed amount and unique reference',init.data.transfer.qrUrl.includes('0000000000')&&init.data.transfer.qrUrl.includes('amount=70000')&&init.data.transfer.reference===`FLKT${r.id}`);
 await api(p,customer.token,{action:'INIT'});check('repeated init creates one transfer',await prisma.inspectionBankTransfer.count({where:{serviceRequestId:r.id}})===1);
 env.INSPECTION_BANK_ACCOUNT='1111111111';check('payment keeps account snapshot',(await api(p,customer.token)).data.transfer.accountNumber==='0000000000');env.INSPECTION_BANK_ACCOUNT='0000000000';
 check('customer cannot change amount on report',(await api(p,customer.token,{action:'REPORT',amount:1})).http===422);
 const report=await api(p,customer.token,{action:'REPORT',note:'Test report'});check('report only sets pending',report.http===200&&report.data.transfer.status==='PENDING'&&report.data.paymentStatus==='UNPAID');
 check('report does not close request',(await prisma.serviceRequest.findUniqueOrThrow({where:{id:r.id}})).status==='REPAIR_DECLINED');
 await api(p,customer.token,{action:'REPORT',note:'Repeat'});check('duplicate report does not duplicate audit',await prisma.serviceRequestStatusHistory.count({where:{serviceRequestId:r.id,action:'INSPECTION_BANK_REPORTED'}})===1);
 check('pending transfer is in admin queue',(await api('/admin/inspection-transfers',admin.token)).data.some((i:any)=>i.serviceRequestId===String(r.id)));
 check('customer cannot open admin queue',(await api('/admin/inspection-transfers',customer.token)).http===403);
 check('cash blocked while bank pending',(await cash(r.id)).http===409);
 const confirm={action:'CONFIRM',reportVersion:1,note:'Matched bank statement in test',transactionId:'TEST-BANK-001',receivedAmount:70000,confirmed:true};
 check('customer cannot confirm bank payment',(await api(p,customer.token,confirm)).http===403);
 check('admin cannot report as customer',(await api(p,admin.token,{action:'REPORT'})).http===403);
 check('wrong received amount rejected',(await api(p,admin.token,{...confirm,receivedAmount:69999})).http===422);
 check('confirmation checkbox required',(await api(p,admin.token,{...confirm,confirmed:false})).http===422);
 check('admin can request recheck',(await api(p,admin.token,{action:'REJECT',reportVersion:1,note:'No matching transfer found'})).data.transfer.status==='REJECTED');
 const again=await api(p,customer.token,{action:'REPORT',note:'Please check again'});check('resubmission increments review version',again.data.transfer.reportVersion===2);
 check('stale admin review rejected',(await api(p,admin.token,confirm)).http===409);
 const paid=await api(p,admin.token,{...confirm,reportVersion:2});check('admin confirmation records paid transfer',paid.http===200&&paid.data.paymentStatus==='PAID'&&paid.data.method==='BANK_TRANSFER');
 const closed=await prisma.serviceRequest.findUniqueOrThrow({where:{id:r.id}});check('paid request closes with admin and receipt',closed.status==='CLOSED'&&closed.serviceStatus==='CLOSED'&&closed.inspectionCollectedBy===admin.id&&closed.inspectionReceiptNote?.includes('TEST-BANK-001'));
 check('customer request exposes real bank payment method',(await api(`/service-requests/${r.id}`,customer.token)).data.inspectionPaymentMethod==='BANK_TRANSFER');
 check('admin detail exposes real bank payment method',(await api(`/admin/requests/${r.id}`,admin.token)).data.inspectionPaymentMethod==='BANK_TRANSFER');
 check('duplicate confirmation harmless',(await api(p,admin.token,{...confirm,reportVersion:2})).http===200);
 check('confirmation audit created once',await prisma.serviceRequestStatusHistory.count({where:{serviceRequestId:r.id,action:'INSPECTION_BANK_CONFIRMED'}})===1);
 check('no cash after bank confirmation',(await cash(r.id)).http===409);
 check('paid transfer leaves admin queue',!(await api('/admin/inspection-transfers',admin.token)).data.some((i:any)=>i.serviceRequestId===String(r.id)));
 const second=await fixture();await api(path(second.id),customer.token,{action:'INIT'});await api(path(second.id),customer.token,{action:'REPORT'});
 check('same bank transaction cannot pay another request',(await api(path(second.id),admin.token,confirm)).http===409);
 check('duplicate transaction failure rolls back payment',(await prisma.serviceRequest.findUniqueOrThrow({where:{id:second.id}})).inspectionPaymentStatus==='UNPAID');
 const concurrent=await Promise.all([api(path(second.id),admin.token,{...confirm,transactionId:'TEST-BANK-002'}),api(path(second.id),admin.token,{...confirm,transactionId:'TEST-BANK-003'})]);
 check('concurrent admins record one payment',concurrent.filter(r=>r.http===200).length===1&&concurrent.filter(r=>r.http===409).length===1);
 const third=await fixture();await api(path(third.id),customer.token,{action:'INIT'});check('cash available before transfer report',(await cash(third.id)).http===200);
 check('cash cancels unreported bank order',(await prisma.inspectionBankTransfer.findUniqueOrThrow({where:{serviceRequestId:third.id}})).status==='CANCELLED');
 check('bank report cannot follow cash collection',(await api(path(third.id),customer.token,{action:'REPORT'})).http===409);
 console.log(`All ${passed} bank-transfer checks passed. No money moved, no external QR requests.`);
}finally{
 await prisma.serviceRequestStatusHistory.deleteMany({where:{serviceRequestId:{in:requests}}});await prisma.serviceRequest.deleteMany({where:{id:{in:requests}}});
 if(problemId)await prisma.problemType.delete({where:{id:problemId}});if(deviceId)await prisma.deviceType.delete({where:{id:deviceId}});await prisma.user.deleteMany({where:{id:{in:users}}});await prisma.$disconnect();await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
}
