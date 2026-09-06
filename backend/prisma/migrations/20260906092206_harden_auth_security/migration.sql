/*
  Warnings:

  - Added the required column `token_family` to the `refresh_tokens` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE `refresh_tokens` ADD COLUMN `created_by_ip` VARCHAR(45) NULL,
    ADD COLUMN `last_used_at` DATETIME(3) NULL,
    ADD COLUMN `revoked_reason` VARCHAR(100) NULL,
    ADD COLUMN `token_family` CHAR(36) NOT NULL,
    ADD COLUMN `user_agent_hash` CHAR(64) NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `failed_login_attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    ADD COLUMN `last_login_ip` VARCHAR(45) NULL,
    ADD COLUMN `locked_until` DATETIME(3) NULL,
    ADD COLUMN `password_changed_at` DATETIME(3) NULL,
    ADD COLUMN `token_version` INTEGER UNSIGNED NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `security_audit_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NULL,
    `event_type` ENUM('LOGIN_SUCCESS', 'LOGIN_FAILURE', 'ACCOUNT_LOCKED', 'LOGOUT', 'TOKEN_REFRESHED', 'TOKEN_REUSE_DETECTED', 'PASSWORD_CHANGED', 'ACCESS_DENIED', 'ADMIN_ACTION') NOT NULL,
    `success` BOOLEAN NOT NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent_hash` CHAR(64) NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `security_audit_logs_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `security_audit_logs_event_type_created_at_idx`(`event_type`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `refresh_tokens_token_family_idx` ON `refresh_tokens`(`token_family`);

-- AddForeignKey
ALTER TABLE `security_audit_logs` ADD CONSTRAINT `security_audit_logs_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
