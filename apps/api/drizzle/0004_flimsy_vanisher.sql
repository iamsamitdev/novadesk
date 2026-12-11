CREATE TABLE `sla_pauses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticket_id` integer NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`reason` text NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sla_pauses_ticket_idx` ON `sla_pauses` (`ticket_id`);