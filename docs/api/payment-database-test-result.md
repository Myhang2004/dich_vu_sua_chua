# Payment database test preparation — 2026-11-16

Status: STOPPED before payment migration, following a MariaDB error during
table-scoped permission grants. No source application data was changed.

## Verified source and backup

- Source: dich_vu_sua_chua on localhost:3306, MariaDB 10.4.32, 30 base tables.
- Destination: fixlink_payment_test, utf8mb4 / utf8mb4_unicode_ci.
- Source had no routines, triggers or events at preflight.
- Full dumps used single-transaction, routines/triggers/events, hex blobs and
  primary-key ordering. No existing backup was overwritten.
- Three distinct backup files were produced while correcting preparation helper
  errors. Each is 459465 bytes and has identical SHA-256:
  a5d33557a79d0c1f06a0ec7037fc29046f795b155af0f9987641cdf2e001c5c4
- Verified usable restore:
  .cache/db-backups/dich_vu_sua_chua-20261116102327113-a55218.sql
- Every backup has a separate .sha256 file. Backups are Git-ignored and contain
  actual copied application data; do not publish them or private runtime config.

## Restore verification

All 30 restored tables match the source baseline in exact row counts, extended
table checksums, and SHOW CREATE TABLE hashes (including AUTO_INCREMENT values).
The backup file's hash was unchanged after restore. The database name and access
rights restricted import to the test destination. Dumps were checked for USE,
CREATE DATABASE and qualified source references before import.

## Errors and stopping point

1. First run stopped during the permission-grant step. No tables were imported.
   The helper was changed to escape the account name explicitly in GRANT.
2. Next run stopped at import. No tables existed afterward. The helper removed
   --binary-mode, which is incompatible with its mysql source-command approach.
3. The next restore succeeded and was verified. MariaDB then returned
   ER_CRASHED_ON_USAGE / errno 1194 / SQLSTATE HY000 during table-scoped grants
   for a separate legacy API testing account. No repair or system-table rewrite
   was attempted. The exact damaged object has not been established.

Temporary accounts were created during preparation. Some have test-database-only
rights and others have no granted rights. Their generated passwords were not
printed. Account creation/privilege statements affect MariaDB's privilege system,
not the source FixLink tables. Cleanup was not attempted after error 1194.

## Final read-only verification

- Source structure, rows, checksums and AUTO_INCREMENT values match the original
  pre-operation baseline: true.
- Restored test copy still matches that baseline: true.
- Migration 20261116090000_payment_foundation applied on source: 0.
- Migration 20261116090000_payment_foundation applied on test: 0.
- The three new payment tables have NOT been created.
- Main .env was not edited. Only its DATABASE_URL line was parsed internally to
  resolve the source connection; credentials and other secret values were not
  displayed or copied into this report.

The local machine-readable verification is under
.cache/payment-db-test/verification-report.json. It contains hashes/metadata only.

## Not yet performed

Payment FK/UNIQUE/Decimal/enum tests against MariaDB, concurrent payment tests,
deadlock/lock-timeout reproduction, and legacy HTTP API regression with the
foundation disabled have not run: preparation stopped before migration.

Before continuing, investigate the MariaDB grant error without blindly repairing
system tables, or use a separate disposable MariaDB instance. The restored test
DB already contains copied rows and must not be overwritten automatically.
prepare-payment-test-db.mjs deliberately refuses an existing non-empty target.
Only after the database issue is resolved should a separately guarded operation
confirm the target name, apply the single payment migration to test, and execute
the outstanding tests. No PayPal order/capture/webhook/UI work was performed.
