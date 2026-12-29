import { type TrackingUpdate, type Posting } from "@outpost/contracts";
import { eq, desc, jobs, opportunities } from "@outpost/database";

import { normalize } from "../domain/postingNormalization";
import { trackingHistory } from "../domain/trackingHistory";
import type { Database } from "../utils/database";
import { lockedIndex, linkTracked } from "./opportunities.repository";

const withEmployer = (db: Database) =>
  db
    .select({ row: jobs, employerId: opportunities.employerId })
    .from(jobs)
    .leftJoin(opportunities, eq(opportunities.jobId, jobs.id));

export type Tracked = Awaited<ReturnType<typeof withEmployer>>[number];

export async function tracked(db: Database, id: string) {
  const [item] = await withEmployer(db).where(eq(jobs.id, id));
  if (!item) throw Error("Tracked job missing after save");
  return item;
}

export async function readJobs(db: Database) {
  return withEmployer(db).orderBy(desc(jobs.createdAt));
}

export async function findJob(db: Database, url: string) {
  const [match] = await withEmployer(db).where(eq(jobs.url, url));
  return match;
}

export async function saveTracking(db: Database, id: string, changes: TrackingUpdate) {
  const where = eq(jobs.id, id);

  const saved = await db.transaction(async (tx) => {
    // Serialize moves so concurrent edits preserve the previous event and resume.
    const [current] = await tx.select().from(jobs).where(where).for("update");
    if (!current) return;
    const history = trackingHistory(current, changes);
    const [updated] = await tx
      .update(jobs)
      .set({ ...changes, history })
      .where(where)
      .returning();
    return updated;
  });
  return saved && tracked(db, saved.id);
}

export async function insertJob(db: Database, snapshot: Posting, employerDomain?: string) {
  return db.transaction(async (tx) => {
    const index = await lockedIndex(tx, [snapshot], "tracker");
    const [inserted] = await tx
      .insert(jobs)
      .values(normalize(snapshot))
      .onConflictDoNothing({ target: jobs.url })
      .returning();
    if (inserted) await linkTracked(tx, index, inserted, { employerDomain });
    return inserted;
  });
}
