ALTER TABLE `technician_profiles`
  ADD COLUMN `base_address_line` VARCHAR(500) NULL,
  ADD COLUMN `base_ward` VARCHAR(100) NULL,
  ADD COLUMN `base_district` VARCHAR(100) NULL,
  ADD COLUMN `base_city` VARCHAR(100) NULL;
