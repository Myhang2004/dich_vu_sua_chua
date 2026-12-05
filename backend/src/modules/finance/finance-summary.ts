export interface FinancialEntry {
 key:string;requestId:string;code:string;title:string;technicianId:string|null;technicianName:string;
 purpose:'INSPECTION'|'REPAIR';method:string;amount:string;paidAt:string|null;source:'VERIFIED_PAYMENT'|'RECEIPT'|'VOUCHER'|'LEGACY';
}
export function summarizeFinance(entries:FinancialEntry[]){
 const total={cash:0,sandbox:0,bank:0,other:0,count:0};
 const technicians=new Map<string,{id:string|null;name:string;cash:number;sandbox:number;bank:number;other:number;count:number}>();
 for(const entry of entries){
  const amount=Number(entry.amount);if(!Number.isFinite(amount)||amount<0)continue;
  const bucket=entry.method==='CASH'?'cash':entry.method==='PAYPAL_SANDBOX'?'sandbox':entry.method==='BANK_TRANSFER'?'bank':'other';
  // Integer cents avoid floating-point drift when adding Decimal(12,2) amounts.
  const cents=Math.round(amount*100);total[bucket]+=cents;total.count++;
  const key=entry.technicianId??'unassigned';
  const row=technicians.get(key)??{id:entry.technicianId,name:entry.technicianName,cash:0,sandbox:0,bank:0,other:0,count:0};
  row[bucket]+=cents;row.count++;technicians.set(key,row);
 }
 const present=(r:typeof total)=>({...r,cash:(r.cash/100).toFixed(2),sandbox:(r.sandbox/100).toFixed(2),bank:(r.bank/100).toFixed(2),other:(r.other/100).toFixed(2)});
 return {totals:present(total),technicians:[...technicians.values()].map(r=>({...present(r),id:r.id,name:r.name}))};
}
export function monthMatches(paidAt:string|null,month?:string){
 if(!month)return true;if(!paidAt)return false;
 const d=new Date(paidAt);if(!Number.isFinite(d.getTime()))return false;
 // Reports use calendar months in Vietnam, independently of server timezone.
 return new Date(d.getTime()+7*60*60*1000).toISOString().slice(0,7)===month;
}
