import type { Job, Stage } from "@job-hunter/contracts";
import { boolean, date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const jobs = pgTable("jobs", {
  id: uuid().primaryKey().defaultRandom(),
  url: text().notNull().unique(),
  source: text().notNull().default("Legacy"),
  title: text().notNull(),
  company: text().notNull(),
  facts: jsonb().$type<NonNullable<Job["facts"]>>().notNull().default({}),
  description: text().notNull(),
  stage: text().$type<Stage>().notNull().default("Saved"),
  resumeVersion: text("resume_version").notNull().default(""),
  notes: text().notNull().default(""),
  followUp: date("follow_up"),
  history: jsonb().$type<Job["history"]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const integrationSettings = pgTable("integrations", {
  name: text().primaryKey(),
  enabled: boolean().notNull(),
});

export const excludedCompanies = pgTable("excluded_companies", {
  key: text().primaryKey(),
  company: text().notNull(),
});
