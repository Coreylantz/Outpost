import type { Job, Stage, Preferences, Role, RunCounts } from "@job-hunter/contracts";
import { boolean, date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const jobs = pgTable("jobs", {
  id: uuid().primaryKey().defaultRandom(),
  url: text().unique(),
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

const instant = (name: string) => timestamp(name, { withTimezone: true });
export const profiles = pgTable("discovery_preferences", {
  id: text().primaryKey(),
  preferences: jsonb().$type<Preferences>().notNull(),
});
export const runs = pgTable("discovery_runs", {
  id: uuid().primaryKey().defaultRandom(),
  trigger: text().$type<"scheduled" | "manual">().notNull(),
  slot: text().unique(),
  startedAt: instant("started_at").notNull(),
  finishedAt: instant("finished_at").notNull().defaultNow(),
  status: text().$type<"completed" | "failed">().notNull(),
  counts: jsonb().$type<RunCounts>().notNull(),
});
export const opportunities = pgTable("opportunities", {
  id: uuid().primaryKey().defaultRandom(),
  role: jsonb().$type<Role>().notNull(),
  sources: text().array().notNull(),
  identities: text().array().notNull(),
  firstSeen: instant("first_seen").defaultNow().notNull(),
  lastSeen: instant("last_seen").defaultNow().notNull(),
  qualifiedAt: instant("qualified_at"),
  review: text().$type<"unread" | "reviewed" | "dismissed" | "saved">().default("unread").notNull(),
  availability: text().$type<"unknown" | "open" | "closed">().default("unknown").notNull(),
  evidence: text(),
  checkedAt: instant("checked_at"),
  jobId: uuid("job_id")
    .unique()
    .references(() => jobs.id, { onDelete: "cascade" }),
});
