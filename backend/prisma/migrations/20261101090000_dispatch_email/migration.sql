ALTER TABLE `dispatch_notifications`
  ADD COLUMN `email_pending` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `email_sent_at` DATETIME(3) NULL,
  ADD COLUMN `email_next_attempt_at` DATETIME(3) NULL,
  ADD COLUMN `email_attempts` INTEGER NOT NULL DEFAULT 0;
