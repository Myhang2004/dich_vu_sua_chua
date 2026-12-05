-- REVIEW DRAFT ONLY: not a migration, do not execute on main 3306.
-- Replaces the earlier two-table proposal, which was never applied.
-- First rehearse once on a NEW verified clone on isolated port 3308.
-- MariaDB DDL auto-commits: restore another clone on failure, do not retry.
-- No backfill, existing enum changes or new tables.
ALTER TABLE technician_profiles
  ADD COLUMN vetting_documents LONGTEXT NULL,
  ADD COLUMN vetting_review_note TEXT NULL,
  ADD COLUMN vetting_version INT UNSIGNED NULL,
  ADD COLUMN vetting_submitted_version INT UNSIGNED NULL,
  ADD COLUMN vetting_submitted_at DATETIME(3) NULL,
  ADD COLUMN vetting_needs_additions TINYINT UNSIGNED NULL,
  ADD CONSTRAINT technician_vetting_documents_ck CHECK (
    vetting_documents IS NULL OR JSON_VALID(vetting_documents)),
  ADD CONSTRAINT technician_vetting_version_ck CHECK (
    vetting_version IS NULL OR vetting_version > 0),
  ADD CONSTRAINT technician_vetting_submission_ck CHECK (
    (vetting_submitted_version IS NULL AND vetting_submitted_at IS NULL)
    OR (vetting_submitted_version IS NOT NULL AND vetting_submitted_at IS NOT NULL
      AND vetting_version IS NOT NULL AND vetting_submitted_version > 0
      AND vetting_submitted_version <= vetting_version)),
  ADD CONSTRAINT technician_vetting_additions_ck CHECK (
    vetting_needs_additions IS NULL OR vetting_needs_additions IN (0, 1));

-- Existing rows retain NULL in all six fields. Reuse avatarUrl, skills,
-- bio, experienceYears, approvalStatus, approvedByUserId and approvedAt.
-- Never label legacy profiles as evidence-verified without actual review.
-- Service enforces an array of 1..4 evidence metadata objects:
-- {id, kind, storageKey, mimeType, sizeBytes, sha256, uploadedAt}.
-- Kinds: CERTIFICATE, EXPERIENCE, WORK_PHOTO. Portrait via User.avatarUrl.
-- Private evidence files must NEVER be served via public /uploads.
-- JSON_VALID alone is not structural, ownership or file validation.
-- Archive submitted/reviewed snapshots in SecurityAuditLog and retain
-- referenced files. Compare current/submitted versions under a row lock;
-- update approval and audit in one short transaction.
