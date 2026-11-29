import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paypalWebhookEnabled} from './paypal-webhook-policy.js';
const config={NODE_ENV:'test',DATABASE_URL:'mysql://test:placeholder@127.0.0.1:3308/fixlink_payment_test',PAYPAL_MODE:'sandbox',PAYMENT_FOUNDATION_ENABLED:true,PAYPAL_SANDBOX_ENABLED:true,VOUCHER_REWARDS_ENABLED:false,PAYMENT_MAIN_SANDBOX_ENABLED:false,PAYPAL_WEBHOOK_ENABLED:true,PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:false,PAYPAL_SANDBOX_WEBHOOK_ID:'test-webhook'};
test('Existing isolated webhook target remains enabled without main opt-in',()=>assert.equal(paypalWebhookEnabled(config),true));
const main={...config,NODE_ENV:'development',DATABASE_URL:'mysql://test:placeholder@127.0.0.1:3306/dich_vu_sua_chua',PAYMENT_MAIN_SANDBOX_ENABLED:true};
test('Main payment opt-in alone never enables main webhook',()=>assert.equal(paypalWebhookEnabled(main),false));
test('Main webhook requires both explicit opt-ins',()=>{
 assert.equal(paypalWebhookEnabled({...main,PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:true}),true);
 assert.equal(paypalWebhookEnabled({...main,PAYMENT_MAIN_SANDBOX_ENABLED:false,PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:true}),false);
});
for(const flag of ['PAYPAL_WEBHOOK_ENABLED','PAYMENT_FOUNDATION_ENABLED','PAYPAL_SANDBOX_ENABLED'] as const){
 test(`Disabled ${flag} prevents webhook processing`,()=>assert.equal(paypalWebhookEnabled({...main,PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:true,[flag]:false}),false));
}
for(const override of [{PAYPAL_MODE:'live'},{NODE_ENV:'production'},{PAYPAL_SANDBOX_WEBHOOK_ID:'  '},{DATABASE_URL:'mysql://test:placeholder@remote:3306/dich_vu_sua_chua'},{DATABASE_URL:'mysql://test:placeholder@127.0.0.1:3307/dich_vu_sua_chua'},{DATABASE_URL:'mysql://test:placeholder@127.0.0.1:3306/other'}]){
 test(`Reject unsafe webhook configuration ${JSON.stringify(override)}`,()=>assert.equal(paypalWebhookEnabled({...main,PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:true,...override}),false));
}
