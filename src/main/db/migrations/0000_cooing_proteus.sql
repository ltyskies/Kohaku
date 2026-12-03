CREATE TABLE `anime_source_prefs` (
	`source_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`custom_tier` integer
);
--> statement-breakpoint
CREATE TABLE `anime_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`raw_json` text NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `anime_watch_history` (
	`bangumi_subject_id` integer NOT NULL,
	`episode_id` integer NOT NULL,
	`episode_sort` real,
	`last_source_id` text,
	`last_channel` text,
	`position_sec` real DEFAULT 0 NOT NULL,
	`duration_sec` real DEFAULT 0 NOT NULL,
	`synced_to_bgm` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`bangumi_subject_id`, `episode_id`)
);
--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `game_backups` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`zip_path` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`note` text,
	`is_auto` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `game_group_items` (
	`group_id` text NOT NULL,
	`game_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`group_id`, `game_id`),
	FOREIGN KEY (`group_id`) REFERENCES `game_groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `game_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `game_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	`duration_sec` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `games` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`original_title` text,
	`custom_name` text,
	`aliases_json` text DEFAULT '[]' NOT NULL,
	`exe_path` text NOT NULL,
	`work_dir` text,
	`monitor_proc_name` text,
	`save_dir` text,
	`cover_path` text,
	`bg_path` text,
	`description` text,
	`developer` text,
	`release_date` text,
	`tags_json` text DEFAULT '[]' NOT NULL,
	`play_status` text DEFAULT 'unplayed' NOT NULL,
	`is_nsfw` integer DEFAULT 0 NOT NULL,
	`total_playtime_sec` integer DEFAULT 0 NOT NULL,
	`last_played_at` integer,
	`launch_config_json` text DEFAULT '{}' NOT NULL,
	`bangumi_id` integer,
	`vndb_id` text,
	`ymgal_id` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
