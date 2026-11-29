# PayPal Sandbox: inspection and repair payments

## Scope and isolation

INSPECTION and REPAIR are supported. No webhook is implemented.
Runtime requires PAYPAL_SANDBOX_ENABLED=true, PAYMENT_FOUNDATION_ENABLED=true,
non-production, sandbox mode, and DATABASE_URL host 127.0.0.1, port 3308,
database fixlink_payment_test. Default flags remain false. No migration is run.
The isolated launcher additionally verifies the datadir and completed migration.

Existing CASH and BANK_TRANSFER flows retain their existing guards. A PayPal
reservation blocks collecting the same debt through another method. A lost
response does not automatically release this hold or change the request to PAID.
PayPal Sandbox PAID is a demo projection: payment environment SANDBOX and method
PAYPAL_SANDBOX distinguish it from real funds. This must not be deployed as real payment.

## API (customer authentication required)

- GET /api/v1/payments/paypal/inspection/:requestId — eligibility, fixed VND/USD preview, existing transaction.
- POST /api/v1/payments/paypal/inspection/:requestId/orders — empty body only; DB amount and ownership checked.
- GET /api/v1/payments/paypal/repair/:requestId — repair VND/USD preview after voucher.
- POST /api/v1/payments/paypal/repair/:requestId/orders — empty body only; COMPLETED + repair UNPAID, positive debt and a customer-confirmed RepairCompletion required.
- GET /api/v1/payments/paypal/transactions/:id — owned transaction status.
- POST /api/v1/payments/paypal/transactions/:id/capture — empty body only; backend retrieves/verifies PayPal data.

Create stores the foundation reservation before the external call. PayPal receives
the persisted createRequestKey as PayPal-Request-Id. Capture uses the persisted
captureRequestKey. External calls never run inside a DB transaction.
Ambiguous order creation older than five hours needs review rather than minting
another order after the provider idempotency window. Resuming an existing order
does not create a replacement.

Before PAID, the backend verifies: order ID/intent, one purchase unit, local
reference/custom/invoice IDs, configured Business Sandbox Merchant ID, USD and
the stored two-decimal amount. It separately fetches the capture from PayPal and
verifies COMPLETED, one matching capture, final_capture, related order ID and
the captured gross USD amount. Neither URL parameters nor frontend success
messages are trusted as proof.

The final short Serializable transaction locks ServiceRequest again, checks
ownership/payable amount/bank conflicts, records the unique capture ID and audit,
then changes the purpose-specific payment status to PAID and method PAYPAL_SANDBOX.
INSPECTION changes status/serviceStatus to CLOSED; REPAIR preserves COMPLETED and
updates only repair payment columns. It does not mark the independent inspection
payment columns as paid. A status-history row is saved in the same transaction.
Retries of a completed payment return the same result without another history.
Only P2034 write conflicts are retried, at most twice, without an external call.

## Running safely

In a local PowerShell terminal, run the ignored helper:

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode integration
```

Enter only the 3308 root password at the hidden prompt. Integration uses the
real isolated DB and a deterministic PayPal stub, not a real PayPal capture.
It creates synthetic request fixtures with existing FK identifiers, tests
idempotency, lost responses and rollback, then deletes only its own fixtures.
It does not load main .env. Results go to .cache/paypal-step6/.

After integration passes, start the separate backend:

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode backend
```

Prompts: root password 3308, Sandbox Client ID, Sandbox Client Secret (all hidden),
then Business Sandbox Merchant ID. Copy these locally; never put secrets in chat
or commands. Values travel through anonymous stdin, then only child memory/env;
no credential file is written. Main .env is not read or changed by this launcher.
Backend listens on 127.0.0.1:3001. Email and assignment worker are off. Test JWTs
and refresh-cookie name are separate from the normal instance.

In a second terminal:

```powershell
cd D:\DATN\frontend
node node_modules/vite/bin/vite.js --config vite.paypal-test.config.ts
```

Open http://127.0.0.1:5174 (use 127.0.0.1 consistently). This configuration does
not load frontend .env and proxies only to port 3001; strictPort prevents silently
switching ports. Sign in with a customer account from the restored test DB.
Open a booking whose request is REPAIR_DECLINED with a positive UNPAID inspection
fee. Select PayPal Sandbox, check VND/USD, and approve with a **Personal Sandbox**
buyer, different from the receiving Business Sandbox account. Do not use a real
PayPal buyer. Return to FixLink; backend captures and verifies automatically.

## Evidence still required

Repair expansion: builds and 124 unit tests pass. A new `repairIntegration` mode
uses the real 3308 DB with synthetic requests/completions and a PayPal stub. It
checks rejection before customer confirmation, 330,000 - 8,000 = 322,000 VND =
12.88 USD, voucher reservation/rollback, retry after lost response, idempotent
callbacks and preservation of COMPLETED/inspection fields. It cleans only its fixtures.

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode repairIntegration
```

After this passes, restart ONLY test backend 3001 with the usual `-Mode backend
-EnableVouchers` command and reload 127.0.0.1:5174. The already-selected voucher
on an existing unpaid repair request remains selected; no new migration or new
request is needed. Check the expected net USD before Sandbox approval. The return
screen uses the transaction's DB purpose and offers the corresponding review form.
The customer repair payment panel has one refresh button.

Passing unit tests or stub integration does not prove PayPal works end to end.
Step 6 is complete only after a genuine Sandbox buyer approval, PayPal capture
COMPLETED verified by the backend, and persisted PAID/CLOSED in test DB. Keep
sanitized evidence (transaction/order/capture IDs, environment, amounts, state),
never tokens, buyer details, Client Secret or DB password.

## Limits

No webhook/background reconciliation in this step. Closing the browser before
capture may leave an approved/unpaid order. Losing the capture response may
leave funds captured in Sandbox while DB is temporarily UNPAID. Return to the
owned transaction page and choose verify again; backend fetches the existing
order/capture and does not collect it twice. Do not switch payment methods while
a hold exists. No automatic expiry/release, refunds, live mode or administrative
override is provided. Failed verification requires investigation; it never marks
PAID. Network failures retain the hold and allow checking the same transaction.

Official references: [Orders integration](https://developer.paypal.com/api/rest/integration/orders-api),
[API requests and request IDs](https://developer.paypal.com/api/make-api-requests).
