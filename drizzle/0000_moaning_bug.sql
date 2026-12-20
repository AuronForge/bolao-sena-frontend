CREATE TABLE `participations` (
	`id` text PRIMARY KEY NOT NULL,
	`submission_key` text NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`games_json` text NOT NULL,
	`game_count` integer NOT NULL,
	`total_cents` integer NOT NULL,
	`status` text DEFAULT 'pending_payment' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participations_submission_key_unique` ON `participations` (`submission_key`);