ALTER TABLE "employers" ADD COLUMN "identities" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
UPDATE "employers" SET "identities" = ARRAY['FreeHire:' || "provider_slug"] WHERE "provider_slug" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "employers" DROP COLUMN "provider_slug";