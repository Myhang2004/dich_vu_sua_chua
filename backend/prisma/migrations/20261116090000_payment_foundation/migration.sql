-- CreateTable
CREATE TABLE `payment_transactions` (
    `id` VARCHAR(36) NOT NULL,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `initiated_by_user_id` BIGINT UNSIGNED NOT NULL,
    `purpose` ENUM('INSPECTION', 'REPAIR') NOT NULL,
    `provider` ENUM('PAYPAL') NOT NULL DEFAULT 'PAYPAL',
    `environment` ENUM('SANDBOX') NOT NULL DEFAULT 'SANDBOX',
    `status` ENUM('PREPARED', 'CREATING', 'CREATED', 'APPROVED', 'CAPTURING', 'PENDING', 'RECONCILING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', 'NEEDS_REVIEW') NOT NULL DEFAULT 'PREPARED',
    `amount_vnd` DECIMAL(12, 2) NOT NULL,
    `amount_usd` DECIMAL(12, 2) NOT NULL,
    `exchange_rate` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'USD',
    `paypal_order_id` VARCHAR(100) NULL,
    `paypal_capture_id` VARCHAR(100) NULL,
    `create_request_key` VARCHAR(36) NOT NULL,
    `capture_request_key` VARCHAR(36) NOT NULL,
    `active_payment_key` VARCHAR(100) NULL,
    `verified_at` DATETIME(3) NULL,
    `paid_at` DATETIME(3) NULL,
    `expires_at` DATETIME(3) NULL,
    `next_reconcile_at` DATETIME(3) NULL,
    `last_error_code` VARCHAR(100) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pay_create_key_uq`(`create_request_key`),
    UNIQUE INDEX `pay_capture_key_uq`(`capture_request_key`),
    UNIQUE INDEX `pay_active_key_uq`(`active_payment_key`),
    INDEX `pay_request_status_idx`(`service_request_id`, `purpose`, `status`),
    INDEX `pay_reconcile_idx`(`status`, `next_reconcile_at`),
    UNIQUE INDEX `pay_order_uq`(`provider`, `environment`, `paypal_order_id`),
    UNIQUE INDEX `pay_capture_uq`(`provider`, `environment`, `paypal_capture_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_transaction_events` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `payment_transaction_id` VARCHAR(36) NOT NULL,
    `type` VARCHAR(100) NOT NULL,
    `from_status` ENUM('PREPARED', 'CREATING', 'CREATED', 'APPROVED', 'CAPTURING', 'PENDING', 'RECONCILING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', 'NEEDS_REVIEW') NULL,
    `to_status` ENUM('PREPARED', 'CREATING', 'CREATED', 'APPROVED', 'CAPTURING', 'PENDING', 'RECONCILING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', 'NEEDS_REVIEW') NULL,
    `metadata` JSON NULL,
    `deduplication_key` VARCHAR(150) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `pay_event_dedupe_uq`(`deduplication_key`),
    INDEX `pay_event_history_idx`(`payment_transaction_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_webhook_events` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `provider` ENUM('PAYPAL') NOT NULL DEFAULT 'PAYPAL',
    `environment` ENUM('SANDBOX') NOT NULL DEFAULT 'SANDBOX',
    `provider_event_id` VARCHAR(150) NOT NULL,
    `payment_transaction_id` VARCHAR(36) NULL,
    `event_type` VARCHAR(100) NOT NULL,
    `resource_id` VARCHAR(100) NULL,
    `status` ENUM('RECEIVED', 'VERIFIED', 'PROCESSED', 'IGNORED', 'REJECTED', 'RETRY') NOT NULL DEFAULT 'RECEIVED',
    `verification_status` VARCHAR(30) NULL,
    `payload_hash` CHAR(64) NOT NULL,
    `metadata` JSON NULL,
    `attempts` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `next_attempt_at` DATETIME(3) NULL,
    `last_error_code` VARCHAR(100) NULL,
    `verified_at` DATETIME(3) NULL,
    `processed_at` DATETIME(3) NULL,
    `received_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `pay_webhook_retry_idx`(`status`, `next_attempt_at`),
    UNIQUE INDEX `pay_webhook_event_uq`(`provider`, `environment`, `provider_event_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `payment_transactions` ADD CONSTRAINT `payment_transactions_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_transactions` ADD CONSTRAINT `payment_transactions_initiated_by_user_id_fkey` FOREIGN KEY (`initiated_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_transaction_events` ADD CONSTRAINT `payment_transaction_events_payment_transaction_id_fkey` FOREIGN KEY (`payment_transaction_id`) REFERENCES `payment_transactions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_webhook_events` ADD CONSTRAINT `payment_webhook_events_payment_transaction_id_fkey` FOREIGN KEY (`payment_transaction_id`) REFERENCES `payment_transactions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
