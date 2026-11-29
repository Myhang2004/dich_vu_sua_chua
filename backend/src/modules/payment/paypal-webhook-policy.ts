import {sandboxPaymentTarget,type SandboxPolicy} from './sandbox-payment-policy.js';

type WebhookPolicy=SandboxPolicy&{
  PAYPAL_WEBHOOK_ENABLED:boolean;
  PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED:boolean;
  PAYPAL_SANDBOX_WEBHOOK_ID:string;
};

// Main webhook delivery requires its own opt-in, in addition to payment opt-in.
export function paypalWebhookEnabled(config:WebhookPolicy):boolean {
  if(!config.PAYPAL_WEBHOOK_ENABLED||!config.PAYMENT_FOUNDATION_ENABLED||
    !config.PAYPAL_SANDBOX_ENABLED||config.PAYPAL_MODE!=='sandbox'||
    !config.PAYPAL_SANDBOX_WEBHOOK_ID.trim())return false;
  const target=sandboxPaymentTarget(config.DATABASE_URL,config.NODE_ENV,config.PAYMENT_MAIN_SANDBOX_ENABLED);
  return target==='TEST_3308'||(target==='MAIN_3306'&&config.PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED);
}
