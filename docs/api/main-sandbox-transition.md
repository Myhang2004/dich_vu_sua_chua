# Local main application: PayPal Sandbox/voucher transition

## Current status after Stage 5

Stage 4 applied the two reviewed additive migrations to main 3306. The main DB
now has 35 tables; old business data/history was unchanged. A fresh source and DB
backup was created immediately beforehand. Report:
`.cache/main-transition-step4/20261121072745698-49efe46077/result.json`.

Stage 5 activated Sandbox/voucher flags on main .env, added the receiving Merchant
ID and aligned WEB_APP_URL/CORS with `http://localhost:5173`. Database/JWT/SMTP and
all unrelated values were preserved. Sandbox OAuth authentication succeeded; no
order/capture was created. A verified DPAPI CurrentUser encrypted copy of the
original .env is under `.cache/main-transition-step5/20261121073452518-2094ef60b9/`.
It requires the same Windows account to decrypt; never commit or print env secrets.

Backend 3000 and frontend 5173 passed health/CORS checks. Inspection/repair PayPal
and voucher endpoints returned 401 without authentication. Main financial-table
schemas/counts/checksums matched the pre-migration snapshot, and all five new
tables were still empty at the end of the checks. See `smoke-result.json` in the
Stage 5 folder. No test transactions or vouchers from 3308 were copied to main.

The CURRENT backend session is `.cache/main-validation-server.mjs`: it loads main
.env/DB with email and assignment worker paused for validation, and sets
DISABLE_EMAIL only in that process. Main .env's email settings were not changed.
The normal `backend/src/server.ts` entrypoint still starts the ordinary workers.
Stop the validation listener before using `npm run dev` on port 3000.

Next required step is authenticated end-to-end testing from the main frontend:
customer ownership/login, eligible inspection/confirmed-repair debt, genuine
Sandbox approval/capture, persisted PAID and voucher USED, then review reward.
Prior 3308 test success is not proof of a capture on main. Past reviews are not
retroactively rewarded. No webhook/background PayPal reconciliation is present.

## Stage 3 — prepared; main feature remains OFF

Stage 1 backup: `.cache/main-transition-step1/20261121070222667-9ba4535d9c/`.
Stage 2 rehearsal: `.cache/main-transition-step2/20261121071023729-8dfee80e06/`.
Stage 3 read-only check: `.cache/main-transition-step3/1795245478832-7fbf93cd/`.

No migration, permanent DB data write, main .env edit, MariaDB restart or global
SQL-mode change was performed during Stage 3. The check created one temporary
application-pool connection to main and changed ONLY that session's sql_mode.
The connection was closed afterward. Before/after checks showed identical main
table schemas, counts, checksums, global sql_mode and main .env metadata.

## Activation policy

- Existing isolated target remains `127.0.0.1:3308/fixlink_payment_test`.
- Local main target is `localhost` or `127.0.0.1`, port 3306 (or omitted default),
  database `dich_vu_sua_chua`.
- Main requires a NEW, separate `PAYMENT_MAIN_SANDBOX_ENABLED=true` opt-in.
- All feature flags default false. No live PayPal endpoint or production use.
- Foundation is required before PayPal or voucher can be enabled. Wrong targets,
  remote hosts, query/fragment parameters and production mode are rejected.
- Main still uses existing DATABASE_URL; do not point it at test or copy test data
  into main. Provider requests always use the Sandbox host.

The following names will be configured ONLY in a later approved activation step:

| Variable | Purpose |
| --- | --- |
| PAYMENT_MAIN_SANDBOX_ENABLED | Explicit permission for the local main DB |
| PAYMENT_FOUNDATION_ENABLED | Enable migrated storage and collection guards |
| PAYPAL_SANDBOX_ENABLED | Expose Sandbox order/capture checkout |
| VOUCHER_REWARDS_ENABLED | Enable review reward and voucher checkout |
| PAYPAL_MODE | Must remain sandbox |
| PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET | Existing Sandbox app credentials; never put in reports |
| PAYPAL_SANDBOX_MERCHANT_ID | Receiving Business Sandbox account ID |

Main PORT, WEB_APP_URL and CORS_ORIGINS must retain the intended main application
origins. Do not reuse test JWTs/cookies or change main to 3001/5174 by accident.

## SQL mode and readiness

`paymentSessionOptions` adds `initSql` only when foundation is explicitly enabled
and the target policy passes. It appends STRICT_TRANS_TABLES only if neither that
nor STRICT_ALL_TABLES exists, preserving all other modes. It executes SET SESSION,
never SET GLOBAL, and does not modify my.ini. Because modules share the application
pool, strict validation applies to all queries using that pool when enabled.
Legacy workflows therefore still need regression checks before final activation.

`assertPaymentDatabaseReady` runs before the main HTTP listener/assignment worker
and before the isolated test launcher's listener. It only reads:

- Actual database, port, datadir, MariaDB version and session SQL mode.
- Completed migration rows/checksums with no rollback.
- Expected InnoDB/utf8mb4 tables and payment/voucher unique indexes.

Disabled foundation returns before any DB query. A missing/changed migration,
wrong instance, absent tables/indexes or nonstrict session refuses startup, without
running migrations or repairing anything automatically. Errors report safe codes,
not connection strings, credentials or provider tokens.

The real main check in Stage 3 correctly returned PAYMENT_MIGRATION_NOT_READY:
the main migration is intentionally still absent. This is an expected safeguard,
not a failed payment. Unit tests also exercise the ready-main metadata case.

## Next stages (not performed in Stage 3)

1. Prepare a dedicated reviewed migration runner, refresh source/DB backups and
   recheck main identity/activity immediately before DDL.
2. Apply ONLY payment_foundation then review_voucher on main, with feature flags
   still OFF. DDL is not a fully rollbackable transaction; on any failure STOP.
3. Verify five tables, FK/index/CHECK constraints, old data/history checksums.
4. Only then configure opt-in/credentials/origins and start the main app.
5. Regression-test auth, matching/booking, quotations, completion, cash and bank,
   then a genuine PayPal Sandbox capture and voucher redemption on a controlled
   request. Do not call this live money or claim webhook coverage.

Turning flags off is not a complete financial rollback: an already-created or
captured PayPal order/reserved voucher must be reconciled before permitting a
different collection method. Do not clear active payment keys or voucher holds
merely to get past an error. Do not automatically restore main over new records.
