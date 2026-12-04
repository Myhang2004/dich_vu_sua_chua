import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertPaymentDatabaseReady,PAYMENT_MIGRATION_CHECKSUMS,PAYMENT_TABLES} from './payment-readiness.js';
import type {SandboxPolicy} from './sandbox-payment-policy.js';
const config:SandboxPolicy={NODE_ENV:'development',DATABASE_URL:'mysql://demo:placeholder@127.0.0.1:3306/dich_vu_sua_chua',PAYPAL_MODE:'sandbox',PAYMENT_FOUNDATION_ENABLED:true,PAYPAL_SANDBOX_ENABLED:true,VOUCHER_REWARDS_ENABLED:true,PAYMENT_MAIN_SANDBOX_ENABLED:true};
type Reader=Parameters<typeof assertPaymentDatabaseReady>[0];
const identity={db:'dich_vu_sua_chua',port:3306n,datadir:'C:\\xampp\\mysql\\data\\',version:'10.4.32-MariaDB',sqlMode:'NO_ENGINE_SUBSTITUTION,STRICT_TRANS_TABLES'};
const history=():Array<{migration_name:string;checksum:string;finished_at:Date|null;rolled_back_at:Date|null;applied_steps_count:number}>=>Object.entries(PAYMENT_MIGRATION_CHECKSUMS).map(([migration_name,checksum])=>({migration_name,checksum,finished_at:new Date(),rolled_back_at:null,applied_steps_count:1}));
const tables=()=>PAYMENT_TABLES.map(TABLE_NAME=>({TABLE_NAME,ENGINE:'InnoDB',TABLE_COLLATION:'utf8mb4_unicode_ci'}));
const indexes=()=>['pay_create_key_uq','pay_capture_key_uq','pay_active_key_uq','pay_order_uq','pay_capture_uq','pay_event_dedupe_uq','pay_webhook_event_uq','voucher_code_uq','voucher_review_uq','voucher_active_uq','voucher_payment_uq','voucher_paypal_uq'].map(INDEX_NAME=>({INDEX_NAME,NON_UNIQUE:0}));
function reader(results:unknown[]){let queries=0;return {client:{$queryRaw:async()=>{const result=results[queries++];if(result===undefined)throw Error('Unexpected query');return result;}} as unknown as Reader,count:()=>queries};}
test('Disabled foundation never touches metadata/new tables',async()=>assert.deepEqual(await assertPaymentDatabaseReady({} as Reader,{...config,PAYMENT_FOUNDATION_ENABLED:false,PAYPAL_SANDBOX_ENABLED:false,VOUCHER_REWARDS_ENABLED:false}),{enabled:false}));
test('Wrong main opt-in fails before any query',async()=>await assert.rejects(assertPaymentDatabaseReady({} as Reader,{...config,PAYMENT_MAIN_SANDBOX_ENABLED:false})));
test('Ready main DB requires expected schema and strict session',async()=>{const r=reader([[identity],history(),tables(),indexes()]);assert.deepEqual(await assertPaymentDatabaseReady(r.client,config),{enabled:true,target:'MAIN_3306',tablesVerified:5});assert.equal(r.count(),4);});
test('A 3308 connection cannot masquerade as main',async()=>{const r=reader([[{...identity,port:3308n}]]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('Wrong datadir is refused',async()=>{const r=reader([[{...identity,datadir:'D:/unknown/'}]]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('Recovered main directory is accepted only with the same main identity',async()=>{
 const r=reader([[{...identity,datadir:'D:\\FixLinkData\\mariadb-main\\data\\'}],history(),tables(),indexes()]);
 assert.equal((await assertPaymentDatabaseReady(r.client,config)).target,'MAIN_3306');
 for(const datadir of ['D:/DATN/.cache/mysql-clean-recovery/clean-2eb48593765e/data','D:/FixLinkData/mariadb-main/data/../other','D:/FixLinkData/mariadb-main/data-copy']){
  await assert.rejects(assertPaymentDatabaseReady(reader([[{...identity,datadir}]]).client,config));
 }
 await assert.rejects(assertPaymentDatabaseReady(reader([[{...identity,datadir:'D:/FixLinkData/mariadb-main/data',port:3311n}]]).client,config));
});
test('Nonstrict session is refused',async()=>{const r=reader([[{...identity,sqlMode:'NO_ENGINE_SUBSTITUTION'}]]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('Missing migration refuses activation',async()=>{const r=reader([[identity],[]]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('Changed checksum refuses activation',async()=>{const h=history();h[0]!.checksum='changed';const r=reader([[identity],h]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('Missing voucher table refuses activation',async()=>{const r=reader([[identity],history(),tables().slice(0,3)]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('Missing uniqueness refuses activation',async()=>{const r=reader([[identity],history(),tables(),[]]);await assert.rejects(assertPaymentDatabaseReady(r.client,config));});
test('PayPal-only activation does not require voucher schema',async()=>{const r=reader([[identity],history().slice(0,1),tables().slice(0,3),indexes().slice(0,7)]);assert.equal((await assertPaymentDatabaseReady(r.client,{...config,VOUCHER_REWARDS_ENABLED:false})).tablesVerified,3);});
