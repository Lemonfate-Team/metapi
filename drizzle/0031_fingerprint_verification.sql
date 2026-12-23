CREATE TABLE `fingerprint_runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`target_id` integer NOT NULL,
	`channel_id` integer NOT NULL,
	`site_id` integer NOT NULL,
	`account_id` integer,
	`token_id` integer,
	`unit_id` integer,
	`actual_model` text NOT NULL,
	`expected_model` text,
	`trigger` text NOT NULL,
	`status` text NOT NULL,
	`reference_version` text,
	`context_key` text,
	`samples_json` text,
	`candidates_json` text,
	`confidence` real,
	`reason` text,
	`streak` integer DEFAULT 0 NOT NULL,
	`alert` text,
	`created_at` text NOT NULL,
	`finished_at` text
);
--> statement-breakpoint
CREATE INDEX `fingerprint_runs_target_id_idx` ON `fingerprint_runs` (`target_id`,`id`);--> statement-breakpoint
CREATE INDEX `fingerprint_runs_created_at_idx` ON `fingerprint_runs` (`created_at`);--> statement-breakpoint
CREATE TABLE `fingerprint_targets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`channel_id` integer NOT NULL,
	`requested_model` text NOT NULL,
	`actual_model` text NOT NULL,
	`site_id` integer NOT NULL,
	`account_id` integer NOT NULL,
	`token_id` integer,
	`unit_id` integer,
	`expected_override` text,
	`scheduled` integer DEFAULT false NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`channel_id`) REFERENCES `route_channels`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fingerprint_targets_channel_model_unique` ON `fingerprint_targets` (`channel_id`,`actual_model`);