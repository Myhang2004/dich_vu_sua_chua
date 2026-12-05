import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paidRequestEntry,type PaidRequest} from './finance-records.js';
const amount=(n:number)=>({toFixed:(digits:number)=>n.toFixed(digits)});
const date=new Date('2026-12-05T01:00:00Z');
const request=(override:Partial<PaidRequest>={}):PaidRequest=>({id:1n,code:'SR',title:'Repair',status:'COMPLETED',repairDeclinedReason:null,assignedTechnicianUserId:2n,assignedTechnician:{fullName:'Technician'},repairPaymentStatus:'PAID',repairPaymentMethod:'CASH',repairAmountDue:amount(90000),repairPaidAt:date,inspectionPaymentStatus:null,inspectionPaymentMethod:null,inspectionAmountDue:null,inspectionPaidAt:null,statusHistory:[],...override});
test('Cash receipt net amount wins over original quote and totals include inspection once',()=>{
 const r=paidRequestEntry(request({inspectionPaymentStatus:'PAID',inspectionAmountDue:amount(80000),statusHistory:[{action:'REPAIR_PAYMENT_CASH',metadata:{amount:'82000',grossAmount:'90000',discount:'8000'},createdAt:date}]}),[],[]);
 assert.equal(r?.amount,'82000');assert.equal(r?.purpose,'REPAIR');assert.equal(r?.source,'RECEIPT');
});
test('Unpaid and not-required amounts do not contribute to collections',()=>{
 for(const status of ['UNPAID','NOT_REQUIRED',null])assert.equal(paidRequestEntry(request({repairPaymentStatus:status}),[],[]),null);
});
test('Declined service counts only inspection, never rejected quotation repair amount',()=>{
 const r=paidRequestEntry(request({status:'CLOSED',repairDeclinedReason:'No repair',inspectionPaymentStatus:'PAID',inspectionPaymentMethod:'CASH',inspectionAmountDue:amount(60000),inspectionPaidAt:date}),[],[{serviceRequestId:1n,purpose:'INSPECTION',netAmountVnd:amount(54000)}]);
 assert.equal(r?.purpose,'INSPECTION');assert.equal(r?.amount,'54000.00');assert.equal(r?.source,'VOUCHER');
});
test('Verified sandbox transaction uses VND net and cannot use another request or purpose',()=>{
 const r=paidRequestEntry(request({repairPaymentMethod:'PAYPAL_SANDBOX'}),[{serviceRequestId:2n,purpose:'REPAIR',amountVnd:amount(1),environment:'SANDBOX',paidAt:date},{serviceRequestId:1n,purpose:'INSPECTION',amountVnd:amount(2),environment:'SANDBOX',paidAt:date},{serviceRequestId:1n,purpose:'REPAIR',amountVnd:amount(82000),environment:'SANDBOX',paidAt:date}],[]);
 assert.equal(r?.amount,'82000.00');assert.equal(r?.source,'VERIFIED_PAYMENT');assert.equal(r?.method,'PAYPAL_SANDBOX');
});
test('Old payments without receipt explicitly mark legacy amount and missing date',()=>{
 const r=paidRequestEntry(request({repairPaymentMethod:null,repairPaidAt:null,statusHistory:[{action:'REPAIR_PAYMENT_CASH',metadata:{amount:'invalid'},createdAt:date}]}),[],[]);
 assert.equal(r?.source,'LEGACY');assert.equal(r?.method,'UNKNOWN');assert.equal(r?.paidAt,null);
});
