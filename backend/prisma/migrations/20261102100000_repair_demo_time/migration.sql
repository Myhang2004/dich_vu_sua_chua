ALTER TABLE `service_requests`
 ADD COLUMN `is_test_request` BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN `demo_time_enabled` BOOLEAN NOT NULL DEFAULT false;
