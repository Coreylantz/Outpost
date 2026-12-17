import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const jobs = pgTable("jobs", {
  id: uuid().primaryKey().defaultRandom(),
  url: text().notNull().unique(),
  title: text().notNull(),
  company: text().notNull(),
  description: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
