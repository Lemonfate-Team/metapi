ALTER TABLE `fingerprint_targets` ADD `enabled` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `sample_count_override` integer;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `timeout_ms_override` integer;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `confidence_threshold_override` real;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `alert_streak_override` integer;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `note` text;