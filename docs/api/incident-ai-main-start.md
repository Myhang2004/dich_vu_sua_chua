# Local main AI startup

The AI migration was applied on main 3306 with runtime AI disabled. The report is
under ignored `.cache/gemini-main-preparation/main-migrations/20261124095026862-faa57303`.
It verifies the old business tables unchanged, exactly one migration history row,
three empty AI tables, unchanged main .env and unchanged global SQL mode.

Start `D:\DATN\.cache\gemini-main-preparation\run-main-ai-backend.ps1` in a terminal
after stopping only the known backend 3000. Confirm Free Tier/no linked billing.
The wrapper decrypts the existing CurrentUser DPAPI key in memory, sends it through
stdin and starts the normal server entry point. No secrets are placed in arguments,
source, reports or the main .env. No automatic Gemini request is made.

Only AI runtime flags and the verified main data directory are set for the child
process. Existing payment/webhook configuration, normal server and assignment worker
are retained. Frontend remains the normal 5173 build, not isolated 5175.

In Admin /admin/ai, initialize settings OFF if not yet configured. Use small limits
initially: user/day 2, user/minute 1, global/day 5, concurrency 1. Initialization
requires a reason and starts OFF. Then explicitly enable through the Admin form
with Free Tier confirmation and a reason. Test one customer analysis and canonical
suggestion application, then verify saved details and usage in Admin.

Main runtime activation and real main Gemini analysis have not yet been verified
by this preparation. Do not report them completed until observed.

Rollback: turn off analysis in Admin. Stop this wrapper and start the usual
`npm run dev` without AI process overrides to return to the main .env defaults.
Do not drop tables or revert unrelated payment settings. Keep the DPAPI file secret
and under ignored .cache; it works only under the Windows account that saved it.
