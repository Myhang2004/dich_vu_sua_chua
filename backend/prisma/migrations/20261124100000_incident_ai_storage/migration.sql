-- Additive AI storage migration. Apply only after verified backup and explicit target approval.
-- New tables only. Existing business data and runtime feature flags remain unchanged.
CREATE TABLE `incident_ai_settings` (
 `id` TINYINT UNSIGNED NOT NULL,
 `enabled` BOOLEAN NOT NULL DEFAULT FALSE,
 `free_tier_confirmed` BOOLEAN NOT NULL DEFAULT FALSE,
 `model` VARCHAR(80) NOT NULL DEFAULT 'gemini-3.5-flash-lite',
 `fallback_enabled` BOOLEAN NOT NULL DEFAULT FALSE,
 `user_daily_limit` INT UNSIGNED NOT NULL DEFAULT 10,
 `user_minute_limit` INT UNSIGNED NOT NULL DEFAULT 3,
 `global_daily_limit` INT UNSIGNED NOT NULL DEFAULT 100,
 `global_concurrency` TINYINT UNSIGNED NOT NULL DEFAULT 2,
 `version` INT UNSIGNED NOT NULL DEFAULT 1,
 `updated_by_user_id` BIGINT UNSIGNED NULL,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`),
 CONSTRAINT `ai_settings_singleton_ck` CHECK (`id` = 1),
 CONSTRAINT `ai_settings_model_ck` CHECK (`model` = 'gemini-3.5-flash-lite' AND `fallback_enabled` = FALSE),
 CONSTRAINT `ai_settings_limits_ck` CHECK (`user_daily_limit` BETWEEN 1 AND 100 AND `user_minute_limit` BETWEEN 1 AND 10 AND `global_daily_limit` BETWEEN 1 AND 1000 AND `global_concurrency` BETWEEN 1 AND 2),
 CONSTRAINT `ai_settings_editor_fk` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `incident_ai_daily_usage` (
 `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
 `scope_key` VARCHAR(40) NOT NULL,
 `customer_id` BIGINT UNSIGNED NULL,
 `quota_day` DATE NOT NULL,
 `reserved_count` INT UNSIGNED NOT NULL DEFAULT 0,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`),
 UNIQUE KEY `ai_usage_scope_day_uq` (`scope_key`,`quota_day`),
 KEY `ai_usage_customer_day_idx` (`customer_id`,`quota_day`),
 CONSTRAINT `ai_usage_scope_ck` CHECK ((`scope_key` = 'GLOBAL' AND `customer_id` IS NULL) OR (`scope_key` LIKE 'USER:%' AND `customer_id` IS NOT NULL)),
 CONSTRAINT `ai_usage_customer_fk` FOREIGN KEY (`customer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `incident_ai_analyses` (
 `id` VARCHAR(36) NOT NULL,
 `customer_id` BIGINT UNSIGNED NOT NULL,
 `device_type_id` BIGINT UNSIGNED NOT NULL,
 `service_request_id` BIGINT UNSIGNED NULL,
 `idempotency_key` VARCHAR(36) NOT NULL,
 `input_hash` CHAR(64) NOT NULL,
 `active_user_key` VARCHAR(40) NULL,
 `status` ENUM('RESERVED','RUNNING','SUCCEEDED','FAILED','EXPIRED') NOT NULL DEFAULT 'RESERVED',
 `description` VARCHAR(2000) NULL,
 `image_metadata` JSON NOT NULL,
 `catalog_snapshot` JSON NOT NULL,
 `requested_model` VARCHAR(80) NOT NULL,
 `returned_model` VARCHAR(100) NULL,
 `prompt_version` VARCHAR(40) NOT NULL,
 `settings_version` INT UNSIGNED NOT NULL,
 `quota_day` DATE NOT NULL,
 `result` JSON NULL,
 `error_code` VARCHAR(100) NULL,
 `lease_token` VARCHAR(36) NULL,
 `lease_until` DATETIME(3) NULL,
 `started_at` DATETIME(3) NULL,
 `finished_at` DATETIME(3) NULL,
 `expires_at` DATETIME(3) NOT NULL,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`),
 UNIQUE KEY `ai_analysis_idempotency_uq` (`customer_id`,`idempotency_key`),
 UNIQUE KEY `ai_analysis_active_user_uq` (`active_user_key`),
 KEY `ai_analysis_customer_time_idx` (`customer_id`,`created_at`),
 KEY `ai_analysis_lease_idx` (`status`,`lease_until`),
 KEY `ai_analysis_request_idx` (`service_request_id`),
 KEY `ai_analysis_device_idx` (`device_type_id`),
 KEY `ai_analysis_expiry_idx` (`expires_at`),
 CONSTRAINT `ai_analysis_state_ck` CHECK (
  (`status` IN ('RESERVED','RUNNING') AND `active_user_key` IS NOT NULL AND `lease_token` IS NOT NULL AND `lease_until` IS NOT NULL AND `finished_at` IS NULL)
  OR (`status` IN ('SUCCEEDED','FAILED','EXPIRED') AND `active_user_key` IS NULL AND `lease_token` IS NULL AND `lease_until` IS NULL AND `finished_at` IS NOT NULL)
 ),
 CONSTRAINT `ai_analysis_success_ck` CHECK (`status` <> 'SUCCEEDED' OR (`result` IS NOT NULL AND `returned_model` IS NOT NULL AND `error_code` IS NULL)),
 CONSTRAINT `ai_analysis_customer_fk` FOREIGN KEY (`customer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT `ai_analysis_device_fk` FOREIGN KEY (`device_type_id`) REFERENCES `device_types` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT `ai_analysis_request_fk` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- No INSERT here. Singleton settings initialization must be reviewed separately
-- and start disabled. Do not enable AI as a side effect of applying a schema.
