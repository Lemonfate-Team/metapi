ALTER TABLE `fingerprint_targets` ADD `api_protocol_override` text;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `reasoning_effort_override` text;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `service_tier_override` text;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `stream_override` integer;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `parallel_override` integer;--> statement-breakpoint
ALTER TABLE `fingerprint_targets` ADD `relaxed_mode_override` integer;