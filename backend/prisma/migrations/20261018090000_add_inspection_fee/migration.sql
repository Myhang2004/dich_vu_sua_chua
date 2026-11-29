-- Phí kiểm tra hiện hành do Admin cấu hình theo loại thiết bị.
ALTER TABLE `device_types`
    ADD COLUMN `inspection_fee` DECIMAL(12, 2) NOT NULL DEFAULT 0.00;

-- Mức phí được chốt tại thời điểm khách tạo yêu cầu.
ALTER TABLE `service_requests`
    ADD COLUMN `inspection_fee` DECIMAL(12, 2) NOT NULL DEFAULT 0.00;
