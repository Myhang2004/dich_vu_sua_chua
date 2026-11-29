import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sandboxPaymentTarget,assertSandboxPolicy,paymentSessionOptions,PAYMENT_STRICT_SESSION_SQL,type SandboxPolicy} from './sandbox-payment-policy.js';
const testUrl='mysql://demo:placeholder@127.0.0.1:3308/fixlink_payment_test';
const mainUrl='mysql://demo:placeholder@127.0.0.1:3306/dich_vu_sua_chua';
export const policy:SandboxPolicy={NODE_ENV:'development',DATABASE_URL:mainUrl,PAYPAL_MODE:'sandbox',PAYMENT_FOUNDATION_ENABLED:false,PAYPAL_SANDBOX_ENABLED:false,VOUCHER_REWARDS_ENABLED:false,PAYMENT_MAIN_SANDBOX_ENABLED:false};
test('All features OFF preserve the legacy pool options',()=>{assertSandboxPolicy(policy);assert.deepEqual(paymentSessionOptions(policy),{});});
test('3308 existing test target remains supported',()=>assert.equal(sandboxPaymentTarget(testUrl,'test'),'TEST_3308'));
test('Main DB is refused unless explicitly opted in',()=>{assert.equal(sandboxPaymentTarget(mainUrl,'development'),null);assert.equal(sandboxPaymentTarget(mainUrl,'development',true),'MAIN_3306');});
test('Localhost and default main port are accepted with opt-in',()=>assert.equal(sandboxPaymentTarget('mysql://demo:placeholder@localhost/dich_vu_sua_chua','development',true),'MAIN_3306'));
for(const [name,url,environment] of [
 ['remote','mysql://demo:placeholder@db.example.com:3306/dich_vu_sua_chua','development'],
 ['wrong DB','mysql://demo:placeholder@127.0.0.1:3306/other','development'],
 ['wrong port','mysql://demo:placeholder@127.0.0.1:3307/dich_vu_sua_chua','development'],
 ['production',mainUrl,'production'],['invalid','invalid','development'],
 ['query params',mainUrl+'?database=other','development'],
] as const)test(`Reject ${name} target even with main opt-in`,()=>assert.equal(sandboxPaymentTarget(url,environment,true),null));
test('Main feature flags alone cannot accidentally enable the foundation',()=>assert.throws(()=>assertSandboxPolicy({...policy,PAYMENT_FOUNDATION_ENABLED:true,PAYPAL_SANDBOX_ENABLED:true})));
test('Voucher requires foundation before table queries',()=>assert.throws(()=>assertSandboxPolicy({...policy,DATABASE_URL:testUrl,VOUCHER_REWARDS_ENABLED:true})));
test('Live mode always refused',()=>assert.throws(()=>assertSandboxPolicy({...policy,PAYMENT_FOUNDATION_ENABLED:true,PAYMENT_MAIN_SANDBOX_ENABLED:true,PAYPAL_MODE:'live'})));
test('Session initializer activates only after validated foundation opt-in',()=>assert.deepEqual(paymentSessionOptions({...policy,PAYMENT_FOUNDATION_ENABLED:true,PAYMENT_MAIN_SANDBOX_ENABLED:true}),{initSql:PAYMENT_STRICT_SESSION_SQL}));
test('Strict mode initialization preserves modes and never changes GLOBAL',()=>{assert.match(PAYMENT_STRICT_SESSION_SQL,/^SET SESSION sql_mode/);assert.ok(PAYMENT_STRICT_SESSION_SQL.includes('@@SESSION.sql_mode'));assert.ok(!PAYMENT_STRICT_SESSION_SQL.includes('GLOBAL'));});
