-- CreateTable
CREATE TABLE `users` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(255) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `full_name` VARCHAR(150) NOT NULL,
    `avatar_url` VARCHAR(500) NULL,
    `role` ENUM('CUSTOMER', 'TECHNICIAN', 'ADMIN') NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'BLOCKED') NOT NULL DEFAULT 'ACTIVE',
    `email_verified_at` DATETIME(3) NULL,
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_phone_key`(`phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_addresses` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `label` VARCHAR(100) NOT NULL,
    `contact_name` VARCHAR(150) NOT NULL,
    `contact_phone` VARCHAR(20) NOT NULL,
    `address_line` VARCHAR(500) NOT NULL,
    `ward` VARCHAR(100) NULL,
    `district` VARCHAR(100) NULL,
    `city` VARCHAR(100) NOT NULL,
    `latitude` DECIMAL(10, 7) NOT NULL,
    `longitude` DECIMAL(10, 7) NOT NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `customer_addresses_customer_id_idx`(`customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technician_profiles` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT UNSIGNED NOT NULL,
    `bio` TEXT NULL,
    `experience_years` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `approval_status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `working_status` ENUM('AVAILABLE', 'BUSY', 'OFFLINE') NOT NULL DEFAULT 'OFFLINE',
    `service_radius_km` DECIMAL(5, 2) NOT NULL DEFAULT 15,
    `base_latitude` DECIMAL(10, 7) NOT NULL,
    `base_longitude` DECIMAL(10, 7) NOT NULL,
    `average_rating` DECIMAL(3, 2) NOT NULL DEFAULT 0,
    `review_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `completed_job_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `max_concurrent_jobs` INTEGER UNSIGNED NOT NULL DEFAULT 3,
    `approved_by_user_id` BIGINT UNSIGNED NULL,
    `approved_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `technician_profiles_user_id_key`(`user_id`),
    INDEX `technician_profiles_approval_status_working_status_idx`(`approval_status`, `working_status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `skills` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `skills_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technician_skills` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `skill_id` BIGINT UNSIGNED NOT NULL,
    `proficiency_level` ENUM('BASIC', 'INTERMEDIATE', 'ADVANCED', 'EXPERT') NOT NULL,
    `experience_years` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `is_verified` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `technician_skills_skill_id_technician_id_idx`(`skill_id`, `technician_id`),
    UNIQUE INDEX `technician_skills_technician_id_skill_id_key`(`technician_id`, `skill_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technician_schedules` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `day_of_week` TINYINT UNSIGNED NOT NULL,
    `start_time` TIME(0) NOT NULL,
    `end_time` TIME(0) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `technician_schedules_technician_id_day_of_week_idx`(`technician_id`, `day_of_week`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technician_time_offs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `technician_time_offs_technician_id_start_at_end_at_idx`(`technician_id`, `start_at`, `end_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `device_types` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `icon_url` VARCHAR(500) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `device_types_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `problem_types` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `device_type_id` BIGINT UNSIGNED NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `description` TEXT NULL,
    `estimated_duration_minutes` INTEGER UNSIGNED NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `problem_types_device_type_id_name_key`(`device_type_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `problem_required_skills` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `problem_type_id` BIGINT UNSIGNED NOT NULL,
    `skill_id` BIGINT UNSIGNED NOT NULL,
    `is_required` BOOLEAN NOT NULL DEFAULT true,
    `importance_weight` DECIMAL(5, 4) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `problem_required_skills_problem_type_id_skill_id_key`(`problem_type_id`, `skill_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_requests` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(30) NOT NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `device_type_id` BIGINT UNSIGNED NOT NULL,
    `problem_type_id` BIGINT UNSIGNED NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NOT NULL,
    `priority` ENUM('NORMAL', 'URGENT') NOT NULL DEFAULT 'NORMAL',
    `status` ENUM('PENDING', 'MATCHING', 'AWAITING_BOOKING_CONFIRMATION', 'ASSIGNED', 'TRAVELING', 'INSPECTING', 'AWAITING_QUOTE_APPROVAL', 'QUOTE_APPROVED', 'REPAIRING', 'AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'CANCELLED', 'NO_TECHNICIAN_FOUND') NOT NULL DEFAULT 'PENDING',
    `preferred_start_at` DATETIME(3) NOT NULL,
    `preferred_end_at` DATETIME(3) NOT NULL,
    `estimated_duration_minutes` INTEGER UNSIGNED NOT NULL,
    `contact_name` VARCHAR(150) NOT NULL,
    `contact_phone` VARCHAR(20) NOT NULL,
    `address_line` VARCHAR(500) NOT NULL,
    `ward` VARCHAR(100) NULL,
    `district` VARCHAR(100) NULL,
    `city` VARCHAR(100) NOT NULL,
    `latitude` DECIMAL(10, 7) NOT NULL,
    `longitude` DECIMAL(10, 7) NOT NULL,
    `assigned_technician_user_id` BIGINT UNSIGNED NULL,
    `cancelled_by_user_id` BIGINT UNSIGNED NULL,
    `cancellation_reason` VARCHAR(500) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `service_requests_code_key`(`code`),
    INDEX `service_requests_customer_id_status_idx`(`customer_id`, `status`),
    INDEX `service_requests_assigned_technician_user_id_status_idx`(`assigned_technician_user_id`, `status`),
    INDEX `service_requests_problem_type_id_status_idx`(`problem_type_id`, `status`),
    INDEX `service_requests_preferred_start_at_idx`(`preferred_start_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_request_images` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `image_url` VARCHAR(500) NOT NULL,
    `image_type` ENUM('BEFORE_REPAIR', 'DIAGNOSIS', 'AFTER_REPAIR') NOT NULL,
    `uploaded_by_user_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `service_request_images_service_request_id_image_type_idx`(`service_request_id`, `image_type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_configs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `version` INTEGER UNSIGNED NOT NULL,
    `skill_weight` DECIMAL(5, 4) NOT NULL,
    `distance_weight` DECIMAL(5, 4) NOT NULL,
    `availability_weight` DECIMAL(5, 4) NOT NULL,
    `rating_weight` DECIMAL(5, 4) NOT NULL,
    `workload_weight` DECIMAL(5, 4) NOT NULL,
    `max_distance_km` DECIMAL(5, 2) NOT NULL DEFAULT 15,
    `minimum_review_count` INTEGER UNSIGNED NOT NULL DEFAULT 10,
    `default_global_rating` DECIMAL(3, 2) NOT NULL DEFAULT 4.5,
    `result_limit` INTEGER UNSIGNED NOT NULL DEFAULT 5,
    `is_active` BOOLEAN NOT NULL DEFAULT false,
    `created_by_user_id` BIGINT UNSIGNED NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `matching_configs_version_key`(`version`),
    INDEX `matching_configs_is_active_idx`(`is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `matching_runs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `matching_config_id` BIGINT UNSIGNED NOT NULL,
    `status` ENUM('RUNNING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'RUNNING',
    `candidate_count` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `summary` JSON NULL,
    `failure_reason` VARCHAR(1000) NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `matching_runs_service_request_id_created_at_idx`(`service_request_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technician_matches` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `matching_run_id` BIGINT UNSIGNED NOT NULL,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `skill_score` DECIMAL(5, 2) NOT NULL,
    `distance_score` DECIMAL(5, 2) NOT NULL,
    `availability_score` DECIMAL(5, 2) NOT NULL,
    `rating_score` DECIMAL(5, 2) NOT NULL,
    `workload_score` DECIMAL(5, 2) NOT NULL,
    `total_score` DECIMAL(5, 2) NOT NULL,
    `distance_km` DECIMAL(7, 2) NOT NULL,
    `earliest_available_start` DATETIME(3) NOT NULL,
    `active_job_count` INTEGER UNSIGNED NOT NULL,
    `rank_position` INTEGER UNSIGNED NOT NULL,
    `explanation` JSON NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `technician_matches_service_request_id_idx`(`service_request_id`),
    INDEX `technician_matches_technician_id_total_score_idx`(`technician_id`, `total_score`),
    UNIQUE INDEX `technician_matches_matching_run_id_technician_id_key`(`matching_run_id`, `technician_id`),
    UNIQUE INDEX `technician_matches_matching_run_id_rank_position_key`(`matching_run_id`, `rank_position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bookings` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `technician_match_id` BIGINT UNSIGNED NULL,
    `status` ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `scheduled_start_at` DATETIME(3) NOT NULL,
    `scheduled_end_at` DATETIME(3) NOT NULL,
    `response_deadline_at` DATETIME(3) NOT NULL,
    `responded_at` DATETIME(3) NULL,
    `rejection_reason` VARCHAR(500) NULL,
    `cancelled_by_user_id` BIGINT UNSIGNED NULL,
    `cancellation_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `bookings_technician_match_id_key`(`technician_match_id`),
    INDEX `bookings_service_request_id_status_idx`(`service_request_id`, `status`),
    INDEX `bookings_technician_id_status_scheduled_start_at_scheduled_e_idx`(`technician_id`, `status`, `scheduled_start_at`, `scheduled_end_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_diagnostics` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `diagnosis` TEXT NOT NULL,
    `recommended_solution` TEXT NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `job_diagnostics_service_request_id_key`(`service_request_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `diagnostic_id` BIGINT UNSIGNED NOT NULL,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `version` INTEGER UNSIGNED NOT NULL,
    `status` ENUM('DRAFT', 'PENDING', 'ACCEPTED', 'REJECTED', 'SUPERSEDED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `labor_cost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `additional_cost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `subtotal` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `note` TEXT NULL,
    `rejection_reason` VARCHAR(500) NULL,
    `valid_until` DATETIME(3) NULL,
    `submitted_at` DATETIME(3) NULL,
    `responded_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `quotations_service_request_id_status_idx`(`service_request_id`, `status`),
    UNIQUE INDEX `quotations_service_request_id_version_key`(`service_request_id`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `quotation_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `quotation_id` BIGINT UNSIGNED NOT NULL,
    `item_type` ENUM('PART', 'SERVICE', 'OTHER') NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `description` VARCHAR(500) NULL,
    `quantity` DECIMAL(10, 2) NOT NULL,
    `unit` VARCHAR(50) NOT NULL,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `line_total` DECIMAL(12, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `quotation_items_quotation_id_idx`(`quotation_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `repair_completions` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `technician_id` BIGINT UNSIGNED NOT NULL,
    `work_performed` TEXT NOT NULL,
    `completion_note` TEXT NULL,
    `warranty_days` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `warranty_end_at` DATETIME(3) NULL,
    `technician_completed_at` DATETIME(3) NOT NULL,
    `customer_confirmed_at` DATETIME(3) NULL,
    `customer_feedback` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `repair_completions_service_request_id_key`(`service_request_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reviews` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `customer_id` BIGINT UNSIGNED NOT NULL,
    `technician_user_id` BIGINT UNSIGNED NOT NULL,
    `rating` TINYINT UNSIGNED NOT NULL,
    `punctuality_rating` TINYINT UNSIGNED NULL,
    `quality_rating` TINYINT UNSIGNED NULL,
    `attitude_rating` TINYINT UNSIGNED NULL,
    `comment` TEXT NULL,
    `status` ENUM('PUBLISHED', 'HIDDEN') NOT NULL DEFAULT 'PUBLISHED',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reviews_service_request_id_key`(`service_request_id`),
    INDEX `reviews_technician_user_id_status_idx`(`technician_user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `service_request_status_histories` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `service_request_id` BIGINT UNSIGNED NOT NULL,
    `from_status` ENUM('PENDING', 'MATCHING', 'AWAITING_BOOKING_CONFIRMATION', 'ASSIGNED', 'TRAVELING', 'INSPECTING', 'AWAITING_QUOTE_APPROVAL', 'QUOTE_APPROVED', 'REPAIRING', 'AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'CANCELLED', 'NO_TECHNICIAN_FOUND') NULL,
    `to_status` ENUM('PENDING', 'MATCHING', 'AWAITING_BOOKING_CONFIRMATION', 'ASSIGNED', 'TRAVELING', 'INSPECTING', 'AWAITING_QUOTE_APPROVAL', 'QUOTE_APPROVED', 'REPAIRING', 'AWAITING_CUSTOMER_CONFIRMATION', 'COMPLETED', 'CANCELLED', 'NO_TECHNICIAN_FOUND') NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `changed_by_user_id` BIGINT UNSIGNED NULL,
    `note` VARCHAR(1000) NULL,
    `metadata` JSON NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `service_request_status_histories_service_request_id_created__idx`(`service_request_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `customer_addresses` ADD CONSTRAINT `customer_addresses_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_profiles` ADD CONSTRAINT `technician_profiles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_profiles` ADD CONSTRAINT `technician_profiles_approved_by_user_id_fkey` FOREIGN KEY (`approved_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_skills` ADD CONSTRAINT `technician_skills_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_skills` ADD CONSTRAINT `technician_skills_skill_id_fkey` FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_schedules` ADD CONSTRAINT `technician_schedules_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_time_offs` ADD CONSTRAINT `technician_time_offs_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `problem_types` ADD CONSTRAINT `problem_types_device_type_id_fkey` FOREIGN KEY (`device_type_id`) REFERENCES `device_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `problem_required_skills` ADD CONSTRAINT `problem_required_skills_problem_type_id_fkey` FOREIGN KEY (`problem_type_id`) REFERENCES `problem_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `problem_required_skills` ADD CONSTRAINT `problem_required_skills_skill_id_fkey` FOREIGN KEY (`skill_id`) REFERENCES `skills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_requests` ADD CONSTRAINT `service_requests_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_requests` ADD CONSTRAINT `service_requests_device_type_id_fkey` FOREIGN KEY (`device_type_id`) REFERENCES `device_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_requests` ADD CONSTRAINT `service_requests_problem_type_id_fkey` FOREIGN KEY (`problem_type_id`) REFERENCES `problem_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_requests` ADD CONSTRAINT `service_requests_assigned_technician_user_id_fkey` FOREIGN KEY (`assigned_technician_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_requests` ADD CONSTRAINT `service_requests_cancelled_by_user_id_fkey` FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_request_images` ADD CONSTRAINT `service_request_images_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_request_images` ADD CONSTRAINT `service_request_images_uploaded_by_user_id_fkey` FOREIGN KEY (`uploaded_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matching_configs` ADD CONSTRAINT `matching_configs_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matching_runs` ADD CONSTRAINT `matching_runs_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `matching_runs` ADD CONSTRAINT `matching_runs_matching_config_id_fkey` FOREIGN KEY (`matching_config_id`) REFERENCES `matching_configs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_matches` ADD CONSTRAINT `technician_matches_matching_run_id_fkey` FOREIGN KEY (`matching_run_id`) REFERENCES `matching_runs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_matches` ADD CONSTRAINT `technician_matches_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `technician_matches` ADD CONSTRAINT `technician_matches_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_technician_match_id_fkey` FOREIGN KEY (`technician_match_id`) REFERENCES `technician_matches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_cancelled_by_user_id_fkey` FOREIGN KEY (`cancelled_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_diagnostics` ADD CONSTRAINT `job_diagnostics_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_diagnostics` ADD CONSTRAINT `job_diagnostics_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_diagnostic_id_fkey` FOREIGN KEY (`diagnostic_id`) REFERENCES `job_diagnostics`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotations` ADD CONSTRAINT `quotations_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `quotation_items` ADD CONSTRAINT `quotation_items_quotation_id_fkey` FOREIGN KEY (`quotation_id`) REFERENCES `quotations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `repair_completions` ADD CONSTRAINT `repair_completions_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `repair_completions` ADD CONSTRAINT `repair_completions_technician_id_fkey` FOREIGN KEY (`technician_id`) REFERENCES `technician_profiles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reviews` ADD CONSTRAINT `reviews_technician_user_id_fkey` FOREIGN KEY (`technician_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_request_status_histories` ADD CONSTRAINT `service_request_status_histories_service_request_id_fkey` FOREIGN KEY (`service_request_id`) REFERENCES `service_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `service_request_status_histories` ADD CONSTRAINT `service_request_status_histories_changed_by_user_id_fkey` FOREIGN KEY (`changed_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
