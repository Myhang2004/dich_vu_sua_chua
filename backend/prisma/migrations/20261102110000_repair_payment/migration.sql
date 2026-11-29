ALTER TABLE `service_requests`
 ADD COLUMN `repair_payment_status` VARCHAR(20) NULL,
 ADD COLUMN `repair_amount_due` DECIMAL(12,2) NULL,
 ADD COLUMN `repair_payment_method` VARCHAR(20) NULL,
 ADD COLUMN `repair_paid_at` DATETIME(3) NULL,
 ADD COLUMN `repair_collected_by` BIGINT UNSIGNED NULL,
 ADD COLUMN `repair_receipt_note` VARCHAR(500) NULL,
 ADD COLUMN `repair_demo_status` VARCHAR(20) NULL,
 ADD COLUMN `repair_demo_version` INTEGER NOT NULL DEFAULT 0;
ALTER TABLE `inspection_bank_transfers` ADD COLUMN `purpose` VARCHAR(20) NOT NULL DEFAULT 'INSPECTION';
UPDATE `service_requests` s JOIN `quotations` q ON q.service_request_id=s.id AND q.status='ACCEPTED'
 SET s.repair_amount_due=q.total_amount,s.repair_payment_status=IF(q.total_amount=0,'NOT_REQUIRED','UNPAID')
 WHERE s.status='COMPLETED';
