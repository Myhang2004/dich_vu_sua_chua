-- Nullable unique keys use MySQL's multiple-NULL behavior: only one active config
-- and only one active matching run per service request can hold a non-NULL key.
ALTER TABLE `matching_configs`
    ADD COLUMN `active_key` BOOLEAN NULL;

CREATE UNIQUE INDEX `matching_configs_active_key_key`
    ON `matching_configs`(`active_key`);

ALTER TABLE `matching_runs`
    ADD COLUMN `active_key` VARCHAR(30) NULL;

CREATE UNIQUE INDEX `matching_runs_active_key_key`
    ON `matching_runs`(`active_key`);
