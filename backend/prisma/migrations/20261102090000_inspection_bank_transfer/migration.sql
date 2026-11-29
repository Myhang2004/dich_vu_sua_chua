ALTER TABLE `service_requests` ADD COLUMN `inspection_payment_method` VARCHAR(20) NULL;
UPDATE `service_requests` SET `inspection_payment_method`='CASH' WHERE `inspection_payment_status`='PAID';
CREATE TABLE `inspection_bank_transfers` (
 `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
 `service_request_id` BIGINT UNSIGNED NOT NULL,
 `status` VARCHAR(20) NOT NULL DEFAULT 'READY',
 `amount` DECIMAL(12,2) NOT NULL,
 `reference` VARCHAR(50) NOT NULL,
 `bank_bin` VARCHAR(6) NOT NULL, `bank_name` VARCHAR(100) NOT NULL,
 `account_number` VARCHAR(30) NOT NULL, `account_name` VARCHAR(150) NOT NULL,
 `report_version` INTEGER NOT NULL DEFAULT 0,
 `customer_note` VARCHAR(500) NULL, `review_note` VARCHAR(500) NULL,
 `transaction_id` VARCHAR(100) NULL, `reported_at` DATETIME(3) NULL,
 `reviewed_at` DATETIME(3) NULL, `reviewed_by` BIGINT UNSIGNED NULL,
 `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `updated_at` DATETIME(3) NOT NULL,
 PRIMARY KEY (`id`), UNIQUE INDEX `inspection_bank_transfers_service_request_id_key` (`service_request_id`),
 UNIQUE INDEX `inspection_bank_transfers_reference_key` (`reference`),
 UNIQUE INDEX `inspection_bank_transfers_transaction_id_key` (`transaction_id`),
 INDEX `inspection_bank_transfers_status_reported_at_idx` (`status`,`reported_at`),
 CONSTRAINT `inspection_bank_transfers_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
