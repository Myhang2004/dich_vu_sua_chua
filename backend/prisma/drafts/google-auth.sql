-- DRAFT ONLY. Not a Prisma migration. Do not apply automatically.
-- Intended target: isolated MariaDB 127.0.0.1:3308 / fixlink_payment_test.
-- Preflight must verify SELECT DATABASE(), @@port, @@datadir and a restorable backup.
-- Additive only: do not update existing users or password-reset challenges.
CREATE TABLE `google_identities` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `google_subject` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `last_login_at` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `google_identities_user_uq` (`user_id`),
  UNIQUE KEY `google_identities_subject_uq` (`google_subject`),
  CONSTRAINT `google_identities_user_fk` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `google_auth_challenges` (
  `id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `browser_digest` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `nonce_digest` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `purpose` ENUM('LOGIN', 'LINK') NOT NULL,
  `google_subject` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NULL,
  `link_user_id` BIGINT UNSIGNED NULL,
  `credential_version` INT UNSIGNED NULL,
  `failed_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `expires_at` DATETIME(3) NOT NULL,
  `consumed_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `google_challenges_browser_uq` (`browser_digest`),
  UNIQUE KEY `google_challenges_nonce_uq` (`nonce_digest`),
  KEY `google_challenges_expiry_idx` (`expires_at`),
  KEY `google_challenges_user_idx` (`link_user_id`),
  CONSTRAINT `google_challenges_user_fk` FOREIGN KEY (`link_user_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `google_challenges_attempts_chk` CHECK (`failed_attempts` <= 5),
  CONSTRAINT `google_challenges_purpose_chk` CHECK (
    (`purpose` = 'LOGIN' AND `google_subject` IS NULL AND `link_user_id` IS NULL AND `credential_version` IS NULL)
    OR (`purpose` = 'LINK' AND `google_subject` IS NOT NULL AND `link_user_id` IS NOT NULL AND `credential_version` IS NOT NULL)
  ),
  CONSTRAINT `google_challenges_expiry_chk` CHECK (`expires_at` > `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
