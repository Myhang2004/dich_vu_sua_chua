# PayPal webhook — isolated 3308 test

Status: implemented and disabled by default. Real Sandbox delivery was verified on
3308 on 2026-11-23. Main 3306 now requires a separate, default-OFF webhook opt-in;
it has not been activated or verified. See paypal-webhook-main-rollout.md.

## Endpoint and configuration

POST `/api/v1/payments/paypal/webhook` (no customer cookie/JWT).
The webhook uses the existing PayPal Sandbox app credentials and Merchant ID.
`PAYPAL_WEBHOOK_ENABLED=true` and `PAYPAL_SANDBOX_WEBHOOK_ID` are required.
Only local `127.0.0.1:3308/fixlink_payment_test` is accepted in development/test.
Do not set these flags in the main .env. The existing 3306 payment flow is unchanged.

Use the secret-input helper:

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode webhookIntegration
```

This uses actual test DB transactions with a PayPal/signature STUB. It tests approved
order processing versus browser capture, parallel duplicate completed events, wrong
capture rejection, and one notification per active Admin. Synthetic rows are removed.
Never report this as a real signed PayPal delivery.

After it passes, register an HTTPS public URL forwarding ONLY to backend 3001.
Do not forward to 3000. Register the SAME Sandbox REST app's events:
`CHECKOUT.ORDER.APPROVED` and `PAYMENT.CAPTURE.COMPLETED`.
Use the registered webhook ID (not Client ID or Merchant ID).

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode backend -EnableVouchers -EnableWebhook
```

The helper prompts for credentials secretly and webhook ID interactively; no .env
changes. Previous test backend must be closed first. Keep MariaDB 3308 running.
No tunnel is installed or started automatically. Protect unrelated routes when
exposing a local test server. Run frontend test on 5174 and use a Personal Sandbox
buyer belonging to a different account from the Business seller.

## Processing

Send the exact received event plus PayPal transmission headers to Sandbox's
`/v1/notifications/verify-webhook-signature`. Only SUCCESS is accepted, before any
event write. Certificate URL hosts are Sandbox-only; never fetch supplied URLs.
Store a SHA256 digest and normalized identifiers, not raw headers/payer data.

APPROVED triggers the same idempotent server capture as the browser. COMPLETED
requires its capture ID to match the independently fetched order/capture. Both paths
verify local invoice/reference/custom ID, configured merchant, USD, amount, COMPLETED
and final capture. Existing request locks, voucher commit, payment audit and status
history are reused. No API call is held inside a DB transaction.

The capture commit creates Admin bell notifications (not emails) in that same
transaction when webhook testing is enabled. This also covers browser-first payment.
Existing Admin notification polling displays them. No manual payment confirmation.

The provider/environment/event-ID unique index deduplicates delivery. Failed or
pending verification returns non-2xx so PayPal can redeliver; verified pending events
are retained as RETRY. No independent retry worker is added. Ignored event types do
not mark PAID. Different content for an existing event ID is rejected.

## Before enabling on main

Require passing DB test and real HTTPS delivery, including:

- Approve and close the browser; server must capture and mark PAID.
- Complete browser capture first; repeated webhook must not add payment/history or
  another Admin notification.
- Wrong merchant, amount, currency, order/capture and invalid signature are rejected.
- Provider timeout and DB rollback leave the payment retryable, with no false PAID.
- Confirm Sandbox labels and Admin notification count in DB/UI.
- Regression-test cash, voucher and inspection/repair payment conditions.

Refund/reversal/chargeback lifecycle is not implemented; this is Sandbox demo only.
Main rollout requires a separate explicit review/change to the target guard.

Official references: https://developer.paypal.com/api/rest/webhooks/rest/ and
https://developer.paypal.com/api/webhooks/v1/ . PayPal's simulator events cannot be
verified with the postback verification endpoint; use actual Sandbox transactions.
