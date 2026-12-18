import type {
  Choice,
  EmployerProfile,
  Job,
  Stage,
  Preferences,
  Role,
  RunCounts,
} from "@job-hunter/contracts";
import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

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
export const employers = pgTable(
  "employers",
  {
    id: uuid().primaryKey().defaultRandom(),
    // Normalized name, as used by company exclusions. Distinct employers may share one.
    key: text().notNull(),
    name: text().notNull(),
    // Sourced from a profile or structured posting data. Several employers may report one.
    domain: text(),
    // Provider aliases as "provider:id". Several providers may each know this employer.
    identities: text().array().notNull().default([]),
    profile: jsonb().$type<EmployerProfile>().notNull().default({}),
    // One cached image, base64 encoded, served locally.
    logo: text(),
    logoType: text("logo_type"),
    preference: text().$type<Choice>().notNull().default("neutral"),
  },
  (table) => [
    index("employers_key_idx").on(table.key),
    index("employers_domain_idx").on(table.domain),
  ],
);
export const industries = pgTable("industries", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
  preference: text().$type<Choice>().notNull().default("neutral"),
});
export const employerIndustries = pgTable(
  "employer_industries",
  {
    employerId: uuid("employer_id")
      .notNull()
      .references(() => employers.id, { onDelete: "cascade" }),
    industryId: uuid("industry_id")
      .notNull()
      .references(() => industries.id, { onDelete: "cascade" }),
    source: text().notNull(),
    retrievedAt: instant("retrieved_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.employerId, table.industryId] })],
);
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
  employerId: uuid("employer_id").references(() => employers.id, { onDelete: "set null" }),
});
