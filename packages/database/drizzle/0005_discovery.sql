CREATE TABLE "opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"role" jsonb NOT NULL,
	"sources" text[] NOT NULL,
	"identities" text[] NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"qualified_at" timestamp with time zone,
	"review" text DEFAULT 'unread' NOT NULL,
	"availability" text DEFAULT 'unknown' NOT NULL,
	"evidence" text,
	"checked_at" timestamp with time zone,
	"job_id" uuid,
	CONSTRAINT "opportunities_job_id_unique" UNIQUE("job_id")
);
--> statement-breakpoint
CREATE TABLE "discovery_preferences" (
	"id" text PRIMARY KEY NOT NULL,
	"preferences" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text NOT NULL,
	"slot" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text NOT NULL,
	"counts" jsonb NOT NULL,
	CONSTRAINT "discovery_runs_slot_unique" UNIQUE("slot")
);
--> statement-breakpoint
ALTER TABLE "jobs" ALTER COLUMN "url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;