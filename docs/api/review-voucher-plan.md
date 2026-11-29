# Review reward voucher — prepared, not activated

Migration 20261116160000_review_voucher was applied successfully ONLY to the isolated
test DB on 3308. Eight database checks passed; old tables, main 3306 and main .env
were unchanged during that run. Pre-migration backup and sanitized report are under
.cache/mariadb-payment-3308/voucher-runs/20261116160336165-3c65f38a0eb8/.
The backup's table set/footer/hash were checked; a fresh restoration drill was not run.

Runtime issuance, customer-scoped wallet, checkout selection/reservation and consumption
are implemented but OFF by default. Prisma schema/client now includes both models and
their FK relations; runtime queries are parameterized. CHECK constraints remain in SQL.
The next required check is voucherIntegration on 3308 before enabling the demo flag.

Current checks: 29 unit tests cover discount/eligibility, disabled zero-query behavior,
issuance reuse, write-error propagation, ownership and test-only environment guards.
These do not replace migration/concurrency tests on MariaDB. Builds pass. Do not
enable VOUCHER_REWARDS_ENABLED until the migration, real DB tests AND checkout
reservation/consumption have passed. No secret or main .env change is required.

Prepared runtime additions: issueReviewVoucher runs inside review.create's existing
transaction; GET /api/v1/vouchers and optional sourceRequestId filter only return the
authenticated customer's rewards. GET never issues rewards. /vouchers is the wallet
page; the inspection review card switches from preview copy to active reward copy
only when the server explicitly advertises the enabled feature.

Prepared migration: 20261116160000_review_voucher. Two new InnoDB tables only:
review_vouchers and voucher_redemptions. No backfill; no change to old debts or
already-issued PayPal orders. This migration depends on Payment Foundation and
must be reviewed/tested on isolated DB 3308 only, never deployed blindly to 3306.
voucher-proposal.prisma is a historical design reference; schema.prisma is authoritative.

## Checkout implementation and test handoff

GET/POST /api/v1/vouchers/checkout/:id provide a server-calculated price and selection.
POST is customer-only; GET also permits the assigned technician and Admin to see the
actual net price. Existing PayPal orders or bank QR rows block selection changes,
including a change back to no voucher. Unstarted reservations can be removed or swapped.
QR creation is explicit so opening the screen does not freeze the price before selection.

PayPal foundation receives a net-price calculator and preparation hook that binds the
reservation before the external Create Order call. Capture revalidates snapshots and
consumes the voucher in the SAME transaction as PAID/history. Lost API responses retain
the reservation. Cash and bank-confirmation paths share snapshot validation/consumption;
repair payments discount only the inspection portion. PayPal now supports both fee
purposes, with a customer-confirmed RepairCompletion required for repair payment.
No existing ServiceRequest gross amount, quotation or issued provider order is repriced.

Run, entering the test DB password only at the hidden prompt:

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode voucherIntegration
```

This uses synthetic requests/reviews, actual 3308 transactions and a PayPal STUB.
It deletes its own fixtures, tests 80,000 VND -> 72,000 VND -> 2.88 USD, one-star
reward eligibility, exclusive reservation, lost response, rollback and replay. It
does not prove genuine PayPal payment or exercise the full bank/cash HTTP UI.
Results are saved to .cache/paypal-step6/voucher-integration-*.json.

Only after that report passes:

```powershell
& "D:\DATN\.cache\mariadb-payment-3308\run-paypal-step6.ps1" -Mode backend -EnableVouchers
```

The launcher requires a successful voucher integration report and uses a separate
3001 backend, 3308 DB, email/worker OFF, test-only env in memory. Main .env is untouched.
Without -EnableVouchers, the flag remains false. Use frontend 127.0.0.1:5174. Submit a
NEW eligible review; older reviews are not retroactively rewarded. Create a subsequent
request AFTER voucher issuance, complete the usual service/decline flow, choose voucher
BEFORE PayPal/QR creation, then approve Sandbox payment. Verify net PAID, USED voucher
and no second use. Genuine discounted capture has not yet been demonstrated.

Rules agreed: every valid review, regardless of stars/comment sentiment, earns
one voucher per source review, owned by its customer. Valid 30 days from issuance.
No rewards for past reviews during migration. Discount 10% of inspection fee,
rounded HALF_UP to whole VND; repair labour/parts are unaffected. Apply at checkout
on a request created after issuance, never on the source request. One voucher per
debt. No reward is issued until a review is successfully persisted.

Activation work after test-migration approval:

1. Merge the proposal into schema with complete inverse relations; generate the
   client offline. Feature flag defaults OFF and returns before any new-table query.
2. Save review and reward in the same transaction. Unique source_review_id prevents
   repeated rewards; do not reissue from repeated GETs. Show code/expiry after submit
   and provide a customer-scoped wallet API/UI.
3. Checkout preview calculates gross/inspection base/discount/net server-side. On
   selection lock request first, then voucher; reserve only AVAILABLE/unexpired/
   customer-owned vouchers. Unique active keys prevent two concurrent redemptions.
4. Attach reservation and net-price snapshot before PayPal Create Order. Existing
   orders without a voucher remain at their original amount and cannot be repriced.
   Final capture verifies net USD, original VND debt and saved discount snapshots.
5. Consume reservation and mark voucher USED in the same transaction as payment
   PAID/history. CASH/BANK_TRANSFER must use the same net snapshot and lock order.
   An uncertain API response keeps the reservation, never releases it on browser
   cancel alone. Reconciliation/release requires verified absence of collection.
6. Test fake-network failures and concurrency on DB 3308, then genuine Sandbox
   capture. Do not claim the feature works before these tests and wallet UI exist.

CHECK constraints in SQL protect statuses, fixed 10%, expiry and net arithmetic;
application validation enforces ownership, time and lifecycle across tables.
Used redemption active keys remain occupied; only verified release clears them.
No background expiry worker is needed for the demo: eligibility compares timestamps.
