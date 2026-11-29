ALTER TABLE `bookings` ADD COLUMN `assignment_source` ENUM('PREFERRED','CLAIM','AUTO','ADMIN') NOT NULL DEFAULT 'PREFERRED', ADD COLUMN `schedule_version` INTEGER UNSIGNED NOT NULL DEFAULT 1;
ALTER TABLE `matching_runs` ADD COLUMN `schedule_version` INTEGER UNSIGNED NOT NULL DEFAULT 1;
ALTER TABLE `service_requests`
 ADD COLUMN `assignment_excluded_technician_ids` JSON NULL,
 ADD COLUMN `assignment_failure_reason` VARCHAR(500) NULL,
 ADD COLUMN `assignment_source` ENUM('PREFERRED','CLAIM','AUTO','ADMIN') NULL,
 ADD COLUMN `assignment_status` ENUM('SELECTING_PREFERRED','WAITING_PREFERRED','OPEN_FOR_CLAIM','AUTO_ASSIGNING','ASSIGNED','NEEDS_ADMIN','CANCELLED') NOT NULL DEFAULT 'SELECTING_PREFERRED',
 ADD COLUMN `auto_assign_at` DATETIME(3) NULL,
 ADD COLUMN `auto_assign_lead_hours` INTEGER UNSIGNED NOT NULL DEFAULT 12,
 ADD COLUMN `schedule_version` INTEGER UNSIGNED NOT NULL DEFAULT 1,
 ADD COLUMN `service_status` ENUM('WAITING_SERVICE','TRAVELING','INSPECTING','AWAITING_QUOTE_APPROVAL','QUOTE_APPROVED','REPAIRING','AWAITING_CUSTOMER_CONFIRMATION','COMPLETED','CANCELLED','REPAIR_DECLINED','CLOSED') NOT NULL DEFAULT 'WAITING_SERVICE';
CREATE TABLE `assignment_policies` (`id` INTEGER NOT NULL DEFAULT 1,`auto_assign_lead_hours` INTEGER NOT NULL DEFAULT 12,`updated_at` DATETIME(3) NOT NULL,PRIMARY KEY (`id`)) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
INSERT INTO `assignment_policies` VALUES (1,12,CURRENT_TIMESTAMP(3));
CREATE TABLE `assignment_events` (`id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,`service_request_id` BIGINT UNSIGNED NOT NULL,`schedule_version` INTEGER UNSIGNED NOT NULL,`action` VARCHAR(100) NOT NULL,`note` VARCHAR(1000) NULL,`metadata` JSON NULL,`created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),INDEX `assignment_events_service_request_id_created_at_idx` (`service_request_id`,`created_at`),PRIMARY KEY (`id`),CONSTRAINT `assignment_events_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `dispatch_notifications` (`id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,`user_id` BIGINT UNSIGNED NOT NULL,`service_request_id` BIGINT UNSIGNED NOT NULL,`title` VARCHAR(200) NOT NULL,`body` VARCHAR(1000) NOT NULL,`created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),`read_at` DATETIME(3) NULL,INDEX `dispatch_notifications_user_id_created_at_idx` (`user_id`,`created_at`),PRIMARY KEY (`id`),CONSTRAINT `dispatch_notifications_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
UPDATE `service_requests` SET `auto_assign_at`=DATE_SUB(`preferred_start_at`,INTERVAL 12 HOUR),
 `service_status`=CASE WHEN `status` IN ('TRAVELING','INSPECTING','AWAITING_QUOTE_APPROVAL','QUOTE_APPROVED','REPAIRING','AWAITING_CUSTOMER_CONFIRMATION','COMPLETED','CANCELLED','REPAIR_DECLINED','CLOSED') THEN `status` ELSE 'WAITING_SERVICE' END,
 `assignment_status`=CASE WHEN `status`='CANCELLED' THEN 'CANCELLED' WHEN `assigned_technician_user_id` IS NOT NULL THEN 'ASSIGNED' WHEN `status`='NO_TECHNICIAN_FOUND' THEN 'NEEDS_ADMIN' ELSE 'SELECTING_PREFERRED' END,
 `assignment_source`=CASE WHEN `assigned_technician_user_id` IS NOT NULL THEN 'PREFERRED' ELSE NULL END;
UPDATE `service_requests` r JOIN `bookings` b ON b.service_request_id=r.id AND b.status='PENDING' SET r.assignment_status='WAITING_PREFERRED' WHERE r.service_status='WAITING_SERVICE' AND r.assigned_technician_user_id IS NULL;
CREATE INDEX `service_requests_dispatch_due_idx` ON `service_requests` (`assignment_status`,`auto_assign_at`);
