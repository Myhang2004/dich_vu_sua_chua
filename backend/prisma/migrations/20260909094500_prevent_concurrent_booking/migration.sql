ALTER TABLE `bookings`
    ADD COLUMN `active_request_key` VARCHAR(30) NULL;

CREATE UNIQUE INDEX `bookings_active_request_key_key`
    ON `bookings`(`active_request_key`);
