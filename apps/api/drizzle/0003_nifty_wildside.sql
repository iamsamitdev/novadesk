CREATE TABLE `dispatches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticket_id` integer NOT NULL,
	`engineer_id` text NOT NULL,
	`status` text DEFAULT 'assigned' NOT NULL,
	`assigned_at` text NOT NULL,
	`en_route_at` text,
	`onsite_at` text,
	`done_at` text,
	FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`engineer_id`) REFERENCES `engineers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `dispatches_ticket_idx` ON `dispatches` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `dispatches_engineer_idx` ON `dispatches` (`engineer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `dispatches_active_ticket_unique` ON `dispatches` (`ticket_id`) WHERE status <> 'done';