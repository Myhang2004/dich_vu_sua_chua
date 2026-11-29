import {Router} from 'express';
import {z} from 'zod';
import {authenticate,requireRole} from '../../middleware/authenticate.js';
import {prisma} from '../../config/database.js';
import {voucherRewardsEnabled} from './review-voucher.runtime.js';
import {presentVoucher,type ReviewVoucherRow} from './review-voucher.service.js';
import {chooseVoucher,voucherPrice} from './voucher-checkout.service.js';
import {Prisma} from '../../generated/prisma/client.js';
import {AppError} from '../../shared/errors/app-error.js';
export const reviewVoucherRouter=Router();
reviewVoucherRouter.use(authenticate);
reviewVoucherRouter.get('/',requireRole('CUSTOMER'),async(req,res)=>{
  if(!voucherRewardsEnabled()){res.json({success:true,data:{enabled:false,items:[]}});return;}
  const query=z.object({sourceRequestId:z.string().regex(/^[1-9]\d{0,18}$/).optional()}).parse(req.query);
  const customerId=BigInt(req.auth!.userId);
  const rows=query.sourceRequestId
    ?await prisma.$queryRaw<ReviewVoucherRow[]>`SELECT * FROM review_vouchers WHERE customer_id=${customerId} AND source_service_request_id=${BigInt(query.sourceRequestId)} ORDER BY issued_at DESC LIMIT 50`
    :await prisma.$queryRaw<ReviewVoucherRow[]>`SELECT * FROM review_vouchers WHERE customer_id=${customerId} ORDER BY issued_at DESC LIMIT 50`;
  res.json({success:true,data:{enabled:true,items:rows.map(v=>presentVoucher(v))}});
});
const idSchema=z.string().regex(/^[1-9]\d{0,18}$/);
async function checkout(id:string,identity:{userId:string;role:string},selection?:{voucherId:string|null}){
  if(!voucherRewardsEnabled())return {enabled:false};
  for(let attempt=0;;attempt++){
    try{return await prisma.$transaction(async tx=>{
      const requestId=BigInt(idSchema.parse(id));await tx.$queryRaw(Prisma.sql`SELECT id FROM service_requests WHERE id=${requestId} FOR UPDATE`);
      const request=await tx.serviceRequest.findUnique({where:{id:requestId}});
      if(!request||request.isTestRequest||!(identity.role==='ADMIN'||identity.role==='CUSTOMER'&&request.customerId===BigInt(identity.userId)||identity.role==='TECHNICIAN'&&request.assignedTechnicianUserId===BigInt(identity.userId)))throw new AppError(404,'SERVICE_REQUEST_NOT_FOUND','Không tìm thấy yêu cầu');
      const purpose=request.status==='COMPLETED'?'REPAIR':'INSPECTION',gross=(purpose==='REPAIR'?request.repairAmountDue:request.inspectionAmountDue)??new Prisma.Decimal(0);
      if(selection)await chooseVoucher(tx,request,purpose,selection.voucherId);
      const price=await voucherPrice(tx,request,purpose,gross,true);
      const rows=identity.role==='CUSTOMER'?await tx.$queryRaw<ReviewVoucherRow[]>`SELECT * FROM review_vouchers WHERE customer_id=${request.customerId} AND status='AVAILABLE' AND expires_at>${new Date()} AND issued_at<${request.createdAt} AND source_service_request_id<>${request.id} ORDER BY expires_at LIMIT 50`:[];
      const paid=(purpose==='REPAIR'?request.repairPaymentStatus:request.inspectionPaymentStatus)==='PAID';
      const bank=await tx.inspectionBankTransfer.findUnique({where:{serviceRequestId:request.id},select:{id:true}});
      const payment=await tx.paymentTransaction.findFirst({where:{serviceRequestId:request.id,purpose,OR:[{activePaymentKey:{not:null}},{status:'COMPLETED'}]},select:{id:true}});
      const due=purpose==='REPAIR'?request.status==='COMPLETED'&&request.repairPaymentStatus==='UNPAID':request.status==='REPAIR_DECLINED'&&request.inspectionPaymentStatus==='UNPAID';
      return {enabled:true,purpose,grossAmountVnd:gross.toFixed(0),discountAmountVnd:price.discount.toFixed(0),netAmountVnd:price.net.toFixed(0),selectedVoucherId:price.reservation?.voucher_id??null,selectionLocked:!due||Boolean(bank||payment),paid,items:rows.map(v=>presentVoucher(v))};
    },{isolationLevel:'Serializable',maxWait:5000,timeout:5000});}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034'&&attempt<2)continue;throw e;}
  }
}
reviewVoucherRouter.get('/checkout/:id',requireRole('CUSTOMER','TECHNICIAN','ADMIN'),async(req,res)=>{res.json({success:true,data:await checkout(req.params.id as string,req.auth!)});});
reviewVoucherRouter.post('/checkout/:id',requireRole('CUSTOMER'),async(req,res)=>{const body=z.object({voucherId:z.uuid().nullable()}).strict().parse(req.body);res.json({success:true,data:await checkout(req.params.id as string,req.auth!,body)});});
