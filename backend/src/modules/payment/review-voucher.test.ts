import {test} from 'node:test';
import assert from 'node:assert/strict';
import {issueReviewVoucher,presentVoucher,voucherTestEnvironmentEnabled,type ReviewVoucherRow,type VoucherStore} from './review-voucher.service.js';
const issued=new Date('2026-11-16T00:00:00Z'),review={id:10n,customerId:1n,serviceRequestId:2n};
const row:ReviewVoucherRow={id:'voucher',code:'FL10-EXAMPLE',customer_id:1n,source_review_id:10n,source_service_request_id:2n,status:'AVAILABLE',percent:10,issued_at:issued,expires_at:new Date('2026-12-16T00:00:00Z'),used_at:null};
test('Feature OFF never queries new tables',async()=>assert.equal(await issueReviewVoucher({} as VoucherStore,false,review),null));
test('Repeated issue returns original voucher and expiry without writes',async()=>{
  let writes=0;const tx={$queryRaw:async()=>[row],$executeRaw:async()=>{writes++;throw Error('Unexpected write')}} as unknown as VoucherStore;
  assert.equal(await issueReviewVoucher(tx,true,review,new Date('2026-11-20')),row);assert.equal(writes,0);
});
test('Conflicting owner rejected',async()=>{
  const tx={$queryRaw:async()=>[{...row,customer_id:99n}]} as unknown as VoucherStore;
  await assert.rejects(issueReviewVoucher(tx,true,review),e=>(e as {code:string}).code==='VOUCHER_OWNER_MISMATCH');
});
test('Exactly one insert and generated non-PII code for a new reward',async()=>{
  let queries=0,inserts=0;let values:unknown[]=[];
  const tx={$queryRaw:async()=>++queries===1?[]:[row],$executeRaw:async(_sql:TemplateStringsArray,...params:unknown[])=>{inserts++;values=params;return 1}} as unknown as VoucherStore;
  await issueReviewVoucher(tx,true,review,issued);assert.equal(inserts,1);assert.equal(queries,2);assert.match(String(values[1]),/^FL10-[A-F0-9]{32}$/);assert.equal((values[6] as Date).getTime()-issued.getTime(),30*86400000);
});
test('Write failure propagates so caller rolls back review transaction',async()=>{
  const error=Error('DB failure');const tx={$queryRaw:async()=>[],$executeRaw:async()=>{throw error}} as unknown as VoucherStore;
  await assert.rejects(issueReviewVoucher(tx,true,review),e=>e===error);
});
test('Presentation marks expired rewards without a DB write',()=>assert.equal(presentVoucher(row,row.expires_at).status,'EXPIRED'));
test('Presentation preserves reserved/used status',()=>{assert.equal(presentVoucher({...row,status:'RESERVED'},issued).status,'RESERVED');assert.equal(presentVoucher({...row,status:'USED'},issued).status,'USED');});
const target='mysql://test:test@127.0.0.1:3308/fixlink_payment_test';
test('Only explicitly enabled isolated test environment allowed',()=>assert.equal(voucherTestEnvironmentEnabled(true,'test',target),true));
test('Main voucher requires an extra explicit opt-in',()=>assert.equal(voucherTestEnvironmentEnabled(true,'development','mysql://test:test@127.0.0.1:3306/dich_vu_sua_chua',true),true));
for(const [name,enabled,nodeEnv,url] of [
  ['off',false,'test',target],['production',true,'production',target],['main',true,'test','mysql://test:test@127.0.0.1:3306/dich_vu_sua_chua'],['other DB',true,'test','mysql://test:test@127.0.0.1:3308/other'],['invalid URL',true,'test','invalid'],
] as const)test(`Reward disabled on ${name}`,()=>assert.equal(voucherTestEnvironmentEnabled(enabled,nodeEnv,url),false));
