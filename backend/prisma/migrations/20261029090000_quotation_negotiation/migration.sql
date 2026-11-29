ALTER TABLE `quotations`
  ADD COLUMN `diagnosis_snapshot` TEXT NULL,
  ADD COLUMN `solution_snapshot` TEXT NULL,
  ADD COLUMN `technician_response` VARCHAR(2000) NULL;
ALTER TABLE `quotation_items` ADD COLUMN `is_inspection_fee` BOOLEAN NOT NULL DEFAULT false;
UPDATE `quotations` q JOIN `job_diagnostics` d ON d.id = q.diagnostic_id
  SET q.diagnosis_snapshot = d.diagnosis, q.solution_snapshot = d.recommended_solution;
UPDATE `quotation_items` SET `is_inspection_fee` = true
  WHERE `item_type` = 'SERVICE' AND `name` = 'Phí kiểm tra'
    AND `description` = 'Phí kiểm tra đã chốt khi tạo yêu cầu';
