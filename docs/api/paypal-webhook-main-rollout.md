# Local main database: PayPal Sandbox webhook rollout

## Prepared, not activated

The webhook target policy now permits the existing local main Sandbox target only
with a separate explicit `PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED=true` opt-in.
This new flag defaults to false. No main .env change, database write, migration,
restart or tunnel change was performed as part of preparing this policy.

Required together: PAYMENT_FOUNDATION_ENABLED, PAYPAL_SANDBOX_ENABLED,
PAYMENT_MAIN_SANDBOX_ENABLED, PAYPAL_WEBHOOK_ENABLED,
PAYPAL_WEBHOOK_MAIN_SANDBOX_ENABLED, and a non-empty PAYPAL_SANDBOX_WEBHOOK_ID.
PAYPAL_MODE must remain sandbox. Production, remote hosts, unexpected databases
and other ports remain refused. Existing isolated test 3308 does not require the
new main opt-in. The same gate controls Admin Sandbox payment notifications.

## Evidence and limits

On 2026-11-23 the user supplied read-only test DB evidence for the 60,000 VND /
2.40 USD inspection payment: one COMPLETED transaction, request PAID and CLOSED,
APPROVED and CAPTURE.COMPLETED webhook rows PROCESSED with verification SUCCESS.
The test return page did not call capture. Redelivery produced one Admin notice.
These are test-3308 observations, not proof of main webhook delivery.

A fresh main backup was restored into a separate generated database on 3308;
all 35 table structures, row counts and checksums matched. The user's restore
result confirmed main data, existing demo data and main .env were unchanged.

## Remaining activation steps

1. Run the existing webhook database regression helper on isolated 3308 after the
   policy change; enter the test password interactively. No migration is needed.
2. Review and deliberately configure the main opt-ins and the Sandbox webhook ID.
   Keep credentials out of command arguments, Git and reports.
3. Restart only the intended main backend and confirm its target/schema readiness.
4. Register/repoint the Sandbox webhook endpoint to the intended main backend;
   ensure its registered ID matches configuration. Do not route test events to an
   unintended database or assume a 3308 order exists on 3306.
5. Test a new main Sandbox order and redelivery, then verify one transaction,
   correct payment projection and one Admin notification.

Rollback of activation means disabling the new webhook flag and restarting the
intended backend. Never undo verified payment records or drop payment tables.
There is no independent retry worker; pending processing relies on PayPal
redelivery. Refund/reversal workflows remain outside this Sandbox implementation.
