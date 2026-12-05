import {Router} from 'express';
import {z} from 'zod';
import {authenticate,requireRole} from '../../middleware/authenticate.js';
import {prisma} from '../../config/database.js';
import {env} from '../../config/env.js';
import {monthMatches,summarizeFinance,type FinancialEntry} from './finance-summary.js';
import {paidRequestEntry} from './finance-records.js';

export const financeRouter=Router();
financeRouter.use(authenticate,requireRole('ADMIN','TECHNICIAN'));
financeRouter.get('/',async(req,res)=>{
 const query=z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),page:z.coerce.number().int().min(1).max(100000).default(1)}).parse(req.query);
 const isAdmin=req.auth!.role==='ADMIN';
 const data=await prisma.$transaction(async tx=>{
  const requests=await tx.serviceRequest.findMany({where:{isTestRequest:false,...(!isAdmin?{assignedTechnicianUserId:BigInt(req.auth!.userId)}:{}),OR:[{repairPaymentStatus:'PAID'},{inspectionPaymentStatus:'PAID'}]},select:{id:true,code:true,title:true,status:true,repairDeclinedReason:true,assignedTechnicianUserId:true,assignedTechnician:{select:{fullName:true}},repairPaymentStatus:true,repairPaymentMethod:true,repairAmountDue:true,repairPaidAt:true,inspectionPaymentStatus:true,inspectionPaymentMethod:true,inspectionAmountDue:true,inspectionPaidAt:true,statusHistory:{where:{action:{in:['REPAIR_PAYMENT_CASH','INSPECTION_CASH_COLLECTED']}},orderBy:{createdAt:'desc'},select:{action:true,metadata:true,createdAt:true}}}});
  const ids=requests.map(r=>r.id);
  // Feature OFF preserves compatibility with databases without payment/voucher tables.
  const payments=env.PAYMENT_FOUNDATION_ENABLED&&ids.length?await tx.paymentTransaction.findMany({where:{serviceRequestId:{in:ids},status:'COMPLETED',verifiedAt:{not:null},paidAt:{not:null}},select:{serviceRequestId:true,purpose:true,amountVnd:true,environment:true,paidAt:true},orderBy:{paidAt:'desc'}}):[];
  const vouchers=env.PAYMENT_FOUNDATION_ENABLED&&env.VOUCHER_REWARDS_ENABLED&&ids.length?await tx.voucherRedemption.findMany({where:{serviceRequestId:{in:ids},status:'USED'},select:{serviceRequestId:true,purpose:true,netAmountVnd:true},orderBy:{usedAt:'desc'}}):[];
  const entries:FinancialEntry[]=[];
  for(const r of requests){const entry=paidRequestEntry(r,payments,vouchers);if(entry)entries.push(entry);}
  return entries;
 },{isolationLevel:'RepeatableRead',timeout:15000});
 const entries=data.filter(e=>monthMatches(e.paidAt,query.month)).sort((a,b)=>(b.paidAt??'').localeCompare(a.paidAt??''));
 const pageSize=5;
 res.json({success:true,data:{...summarizeFinance(entries),month:query.month??null,timezone:'Asia/Ho_Chi_Minh',legacyCount:entries.filter(e=>e.source==='LEGACY').length,undatedCount:data.filter(e=>!e.paidAt).length,items:entries.slice((query.page-1)*pageSize,query.page*pageSize),pagination:{page:query.page,pageSize,total:entries.length},scope:isAdmin?'SYSTEM':'TECHNICIAN'}});
});
