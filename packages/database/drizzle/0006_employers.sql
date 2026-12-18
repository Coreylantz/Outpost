CREATE TABLE "employer_industries" (
	"employer_id" uuid NOT NULL,
	"industry_id" uuid NOT NULL,
	"source" text NOT NULL,
	"retrieved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "employer_industries_employer_id_industry_id_pk" PRIMARY KEY("employer_id","industry_id")
);
--> statement-breakpoint
CREATE TABLE "employers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"domain" text,
	"provider_slug" text,
	"profile" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"logo" text,
	"logo_type" text,
	"preference" text DEFAULT 'neutral' NOT NULL,
	CONSTRAINT "employers_key_unique" UNIQUE("key"),
	CONSTRAINT "employers_domain_unique" UNIQUE("domain")
);
--> statement-breakpoint
CREATE TABLE "industries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"preference" text DEFAULT 'neutral' NOT NULL,
	CONSTRAINT "industries_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "opportunities" ADD COLUMN "employer_id" uuid;--> statement-breakpoint
ALTER TABLE "employer_industries" ADD CONSTRAINT "employer_industries_employer_id_employers_id_fk" FOREIGN KEY ("employer_id") REFERENCES "public"."employers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employer_industries" ADD CONSTRAINT "employer_industries_industry_id_industries_id_fk" FOREIGN KEY ("industry_id") REFERENCES "public"."industries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_employer_id_employers_id_fk" FOREIGN KEY ("employer_id") REFERENCES "public"."employers"("id") ON DELETE set null ON UPDATE no action;