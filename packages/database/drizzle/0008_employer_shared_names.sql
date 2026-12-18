ALTER TABLE "employers" DROP CONSTRAINT "employers_key_unique";--> statement-breakpoint
CREATE INDEX "employers_key_idx" ON "employers" USING btree ("key");