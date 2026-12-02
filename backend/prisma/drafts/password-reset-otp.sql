-- REVIEW DRAFT ONLY. Not in prisma/migrations; do not execute on main 3306.
-- First rehearse on an explicitly verified isolated test database on 3308.
-- Additive: no changes to users, business records, or existing migrations.
CREATE TABLE `password_reset_challenges` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `credential_version` INT UNSIGNED NOT NULL,
  `email_fingerprint` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `otp_digest` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `otp_expires_at` DATETIME(3) NOT NULL,
  `last_sent_at` DATETIME(3) NOT NULL,
  `attempt_window_started_at` DATETIME(3) NOT NULL,
  `failed_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `locked_until` DATETIME(3) NULL,
  `verified_at` DATETIME(3) NULL,
  `reset_grant_digest` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `reset_grant_expires_at` DATETIME(3) NULL,
  `consumed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `password_reset_challenges_user_key` (`user_id`),
  UNIQUE KEY `password_reset_challenges_grant_key` (`reset_grant_digest`),
  KEY `password_reset_challenges_expiry_idx` (`otp_expires_at`),
  CONSTRAINT `password_reset_challenges_user_fk` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `password_reset_challenges_attempts_chk` CHECK (`failed_attempts` <= 5),
  CONSTRAINT `password_reset_challenges_grant_chk` CHECK (
    (`reset_grant_digest` IS NULL AND `reset_grant_expires_at` IS NULL)
    OR (`reset_grant_digest` IS NOT NULL AND `reset_grant_expires_at` IS NOT NULL AND `verified_at` IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
