import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monthMatches,summarizeFinance,type FinancialEntry} from './finance-summary.js';
const entry=(overrides:Partial<FinancialEntry>={}):FinancialEntry=>({key:'1:REPAIR',requestId:'1',code:'SR1',title:'Repair',technicianId:'2',technicianName:'Technician',purpose:'REPAIR',method:'CASH',amount:'82000',paidAt:'2026-12-05T01:00:00Z',source:'RECEIPT',...overrides});
test('Cash is reported net after voucher, separately from sandbox and legacy bank',()=>{
 const result=summarizeFinance([entry(),entry({key:'2',method:'PAYPAL_SANDBOX',amount:'60000'}),entry({key:'3',method:'BANK_TRANSFER',amount:'10000'})]);
 assert.equal(result.totals.cash,'82000.00');assert.equal(result.totals.sandbox,'60000.00');assert.equal(result.totals.bank,'10000.00');assert.equal(result.totals.count,3);
 assert.equal(result.technicians[0]?.cash,'82000.00');
});
test('Inspection-only collections and separate technicians aggregate independently',()=>{
 const result=summarizeFinance([entry({purpose:'INSPECTION',amount:'54000'}),entry({technicianId:'3',technicianName:'Other',amount:'90000'})]);
 assert.equal(result.totals.cash,'144000.00');assert.equal(result.technicians.length,2);
});
test('Reports retain decimal precision and reject invalid amounts',()=>{const r=summarizeFinance([entry({amount:'0.10'}),entry({amount:'0.20'}),entry({amount:'NaN'}),entry({amount:'-10'})]);assert.equal(r.totals.cash,'0.30');assert.equal(r.totals.count,2)});
test('Month boundaries use Vietnam time and unknown dates are not assigned a month',()=>{assert.equal(monthMatches('2026-11-30T17:00:00Z','2026-12'),true);assert.equal(monthMatches('2026-11-30T16:59:59Z','2026-12'),false);assert.equal(monthMatches(null,'2026-12'),false);assert.equal(monthMatches(null),true)});
