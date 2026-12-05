import type {FinancialEntry} from './finance-summary.js';
type Amount={toFixed(n:number):string};
export interface PaidRequest {
 id:bigint;code:string;title:string;status:string;repairDeclinedReason:string|null;
 assignedTechnicianUserId:bigint|null;assignedTechnician:{fullName:string}|null;
 repairPaymentStatus:string|null;repairPaymentMethod:string|null;repairAmountDue:Amount|null;repairPaidAt:Date|null;
 inspectionPaymentStatus:string|null;inspectionPaymentMethod:string|null;inspectionAmountDue:Amount|null;inspectionPaidAt:Date|null;
 statusHistory:{action:string;metadata:unknown;createdAt:Date}[];
}
export interface VerifiedPayment{serviceRequestId:bigint;purpose:string;amountVnd:Amount;environment:string;paidAt:Date|null}
export interface UsedVoucher{serviceRequestId:bigint;purpose:string;netAmountVnd:Amount}
export function paidRequestEntry(r:PaidRequest,payments:VerifiedPayment[],vouchers:UsedVoucher[]):FinancialEntry|null{
 // An approved repair total includes inspection. A declined repair has inspection only.
 const purpose=r.status==='CLOSED'&&r.repairDeclinedReason?'INSPECTION':'REPAIR';
 if((purpose==='REPAIR'?r.repairPaymentStatus:r.inspectionPaymentStatus)!=='PAID')return null;
 const method=(purpose==='REPAIR'?r.repairPaymentMethod:r.inspectionPaymentMethod)??'UNKNOWN';
 const gross=purpose==='REPAIR'?r.repairAmountDue:r.inspectionAmountDue;
 const paidAt=purpose==='REPAIR'?r.repairPaidAt:r.inspectionPaidAt;
 const payment=payments.find(p=>p.serviceRequestId===r.id&&p.purpose===purpose&&p.environment==='SANDBOX');
 const receipt=r.statusHistory.find(h=>h.action===(purpose==='REPAIR'?'REPAIR_PAYMENT_CASH':'INSPECTION_CASH_COLLECTED'));
 const metadata=receipt?.metadata;
 const receiptAmount=metadata&&typeof metadata==='object'&&!Array.isArray(metadata)&&'amount' in metadata?metadata.amount:undefined;
 const validReceipt=(typeof receiptAmount==='string'||typeof receiptAmount==='number')&&/^\d+(\.\d{1,2})?$/.test(String(receiptAmount));
 const voucher=vouchers.find(v=>v.serviceRequestId===r.id&&v.purpose===purpose);
 const source=method==='PAYPAL_SANDBOX'&&payment?'VERIFIED_PAYMENT':method==='CASH'&&validReceipt?'RECEIPT':voucher?'VOUCHER':'LEGACY';
 const amount=source==='VERIFIED_PAYMENT'?payment!.amountVnd.toFixed(2):source==='RECEIPT'?String(receiptAmount):source==='VOUCHER'?voucher!.netAmountVnd.toFixed(2):gross?.toFixed(2);
 if(amount===undefined)return null;
 return {key:`${r.id}:${purpose}`,requestId:String(r.id),code:r.code,title:r.title,technicianId:r.assignedTechnicianUserId?String(r.assignedTechnicianUserId):null,technicianName:r.assignedTechnician?.fullName??'Chưa xác định',purpose,method,amount,paidAt:(paidAt??(source==='VERIFIED_PAYMENT'?payment!.paidAt:source==='RECEIPT'?receipt!.createdAt:null))?.toISOString()??null,source};
}
