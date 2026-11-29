# AI main rollout — preparation only

The main database has not been migrated or activated by this preparation step.
No main `.env`, credentials, database data or existing payment workflow was changed.

## Explicit target protection

`INCIDENT_AI_MAIN_ENABLED` defaults to false. Main storage is permitted only for
mysql on 127.0.0.1:3306/dich_vu_sua_chua in development/test, with the explicit
flag and a nonempty absolute Windows `INCIDENT_AI_MAIN_DATADIR` independently
verified from SQL. Each storage transaction checks the actual port, database and
data directory. Unexpected targets remain rejected; production remains blocked.
Existing reviewed isolated 3308 targets retain their previous behavior.

Runtime analysis and persistence flags, Free Tier confirmation, API key and Admin
settings are still required separately. The main opt-in alone does not enable AI.
No key or password belongs in this document or Git.

## Remaining steps, sequentially

1. Run isolated database regression with the updated code on 3308. Fixture tests
   do not replace this real-database check. Do not rerun helpers requiring empty
   AI tables against the current UI clone containing saved analyses.
2. Inspect the actual main identity and migration history read-only. Create a new
   source backup and database backup and verify restoration in a fresh 3308 clone.
3. Rehearse only the AI migration on that fresh clone; verify old table structures,
   row counts/checksums and new constraints, plus payment/voucher regressions.
4. After explicit approval, apply only the reviewed AI migration on main, while
   keeping AI disabled. MariaDB DDL is not transactionally rolled back; stop on
   failure rather than blindly retrying or resetting.
5. Configure credentials safely and enable a small quota deliberately. Test one
   real analysis, canonical suggestion application, Admin history and OFF behavior.

Do not copy test users, analyses or quotas into main. A rollback first disables
AI runtime flags; retain new tables and saved evidence rather than dropping data.
