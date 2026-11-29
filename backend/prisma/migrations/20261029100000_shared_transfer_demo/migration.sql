CREATE TABLE `inspection_transfer_demos` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `service_request_id` BIGINT UNSIGNED NOT NULL,
  `state` JSON NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `inspection_transfer_demos_service_request_id_key` (`service_request_id`),
  PRIMARY KEY (`id`),
  CONSTRAINT `inspection_transfer_demos_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
