# Incident AI — backend foundation, step 2

This replaces no demo UI yet. The new endpoint is disabled by default. No
migration, database write, main .env edit or changes to payment/assignment logic.

## Endpoint

`POST /api/v1/incident-ai/analyses`, multipart/form-data, authenticated CUSTOMER.
Fields: `deviceTypeId` (positive decimal ID), `description` (3–2000 characters),
`images` (1–2 JPEG/PNG/WebP files, each at most 2 MiB). MIME and file signature
are checked. Additional fields are rejected. Existing inactive catalog entries
are not used; the server reads active device/problem data, up to 100 problems.

The model is pinned to `gemini-3.5-flash-lite`. No fallback, retries, tools, paid
tier activation or image upload to Google's Files API. Image bytes are sent
inline to Google's fixed generateContent endpoint. Keys stay in the request
header, never URLs. Provider error messages and raw data are not logged.

Runtime config (not set in the main .env by this step):

```dotenv
INCIDENT_AI_ENABLED=false
GEMINI_FREE_TIER_CONFIRMED=false
GEMINI_API_KEY=
INCIDENT_AI_USER_DAILY_LIMIT=10
INCIDENT_AI_GLOBAL_DAILY_LIMIT=100
```

Both opt-ins and a key are required. Free Tier confirmation is an operator
attestation, not programmatic billing verification. Keep Google Cloud billing
unlinked. Billing/availability must be reviewed before changing models.

## Output and validation

Output: `mode=ai`, model, ephemeral analysis UUID, deviceTypeId, createdAt,
deviceMatch, observations, suggestions, follow-up questions, limitation, notice,
and `persisted=false`. Names are resolved from the server catalog, not trusted
from model output. Unknown IDs, duplicate IDs, extra fields, unexpected model
versions and suggestions on a mismatched device are rejected. Empty suggestions
are valid when evidence is insufficient. No diagnostic confidence percentage,
price update, request creation or automatic problem selection is performed.

Images/descriptions go to Google. Do not include faces, addresses, phone numbers,
or other personal data. Do not claim PII removal: there is no automated redaction
or EXIF stripping yet. A consent/privacy notice is needed before UI activation.

## Provisional limits

At most 3 attempts/minute and 10/day per user, 100/day globally by default,
one in-flight analysis per user and two globally. Valid attempts count even
when the provider fails, so repeated failures cannot evade the limit. Invalid
input/missing catalog do not consume analysis quota. Days reset at UTC midnight.

These limits are IN MEMORY in a SINGLE backend process. They reset on restart
and are not shared between replicas. They are admission protection for step 2,
NOT the durable usage ledger/Admin controls requested for the finished feature.
Durable quota and saved analysis need a separately reviewed database step.

## Checks and pending work

13 AI checks cover disabled gate, canonical catalog names, unknown/duplicate
IDs, device mismatch, schema failures, quota/reset/concurrency, provider errors,
no fallback and pinned model. Payment/review unit regression: 179 pass.
The HTTP smoke test uses real Express/auth-token/upload handling with fixture
repositories and a stub Gemini transport; it does not connect to a real database
or provider. It checks 401/403, invalid/oversize images, successful response and
disabled-gate behavior. Backend typecheck/build pass.

On 2026-11-24 the isolated real API runner completed with actual Gemini and the
existing 3308 test catalog. It suggested the catalog problem “Chảy nước”; the
second attempt was blocked, DB row counts/checksums and the main .env were
unchanged. It did not connect to 3306. Result evidence is under ignored
.cache/gemini-step2/result-20261124074526128.json. No key or password is in it.
The main AI endpoint remains disabled and results are not persisted.

The successful isolated test does not authorize main activation or imply the full
AI feature is finished. Frontend, saved analysis, durable quota, Admin AI management
and model fallback remain future steps. See incident-ai-persistence-proposal.md
for the storage design, which is not an applied migration.
