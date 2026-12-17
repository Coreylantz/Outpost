ALTER TABLE "jobs" ADD COLUMN "stage" text DEFAULT 'Saved' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "resume_version" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "follow_up" date;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "history" jsonb DEFAULT '[]'::jsonb NOT NULL;