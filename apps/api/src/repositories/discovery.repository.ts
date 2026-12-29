import { type Preferences, type RunCounts, preferences } from "@outpost/contracts";
import {
  eq,
  desc,
  isNull,
  inArray,
  opportunities,
  profiles,
  runs,
  sql,
  and,
} from "@outpost/database";

import { minuteMs } from "../domain/scheduling";
import type { Database } from "../utils/database";

const owner = "owner";
// About three weeks of twice-daily results plus room for manual runs.
const historyLimit = 50;

// Retry a missed slot within the hour while limiting outages to two attempts per hour.
const retryMinutes = 30;
const retryMs = retryMinutes * minuteMs;
const latestRun = 1;
// Keep the existing ten-per-minute limit for a single local owner, including failures.
const manualRunsPerMinute = 10;

type Transaction = Pick<Database, "select" | "insert" | "execute" | "update">;

export async function profile(db: Database) {
  const [saved] = await db.select().from(profiles).where(eq(profiles.id, owner));
  return saved ? preferences.parse(saved.preferences) : null;
}

export async function storePreferences(tx: Transaction, preferences: Preferences) {
  const data = { id: owner, preferences };
  await tx.insert(profiles).values(data).onConflictDoUpdate({ target: profiles.id, set: data });
  // Changing criteria can qualify a role that has already left the feed.
  return tx
    .select({
      id: opportunities.id,
      role: opportunities.role,
      employerId: opportunities.employerId,
    })
    .from(opportunities)
    .where(
      and(
        isNull(opportunities.qualifiedAt),
        eq(opportunities.review, "unread"),
        inArray(opportunities.availability, ["open", "unknown"]),
      ),
    );
}

export async function qualifyOpportunities(tx: Transaction, ids: string[]) {
  if (ids.length)
    await tx
      .update(opportunities)
      .set({ qualifiedAt: new Date() })
      .where(inArray(opportunities.id, ids));
}

export async function listRuns(db: Database) {
  return db.select().from(runs).orderBy(desc(runs.startedAt)).limit(historyLimit);
}

export async function checkRun(
  tx: Transaction,
  scheduled: boolean,
  slot: string | undefined,
  now: Date,
) {
  const lock = await tx.execute(
    sql`select pg_try_advisory_xact_lock(hashtext('outpost-run')) as acquired`,
  );
  const [result] = lock.rows;
  if (!result?.acquired) return { running: true };
  if (!scheduled) {
    const recent = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(sql`${runs.trigger} = 'manual' and ${runs.startedAt} > now() - interval '1 minute'`)
      .limit(manualRunsPerMinute);
    if (recent.length === manualRunsPerMinute) return { limited: true };
  }
  if (slot) {
    const [done] = await tx.select().from(runs).where(eq(runs.slot, slot));
    if (done) return "skip";
    const [last] = await tx
      .select()
      .from(runs)
      .where(eq(runs.trigger, "scheduled"))
      .orderBy(desc(runs.startedAt))
      .limit(latestRun);
    if (last?.status === "failed" && now.getTime() - last.startedAt.getTime() < retryMs)
      return "skip";
  }

  return "ready";
}

export async function recordRun(
  tx: Transaction,
  trigger: "manual" | "scheduled",
  now: Date,
  failed: boolean,
  slot: string | undefined,
  counts: RunCounts,
) {
  const [run] = await tx
    .insert(runs)
    .values({
      trigger,
      startedAt: now,
      finishedAt: new Date(),
      status: failed ? "failed" : "completed",
      slot: failed ? null : slot,
      counts,
    })
    .returning();
  return run;
}
