ALTER TABLE "employers" DROP CONSTRAINT "employers_domain_unique";--> statement-breakpoint
CREATE INDEX "employers_domain_idx" ON "employers" USING btree ("domain");