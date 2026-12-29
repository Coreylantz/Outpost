import { type Role, type RunCounts } from "@outpost/contracts";
import {
  eq,
  desc,
  isNull,
  inArray,
  jobs,
  opportunities,
  sql,
  and,
  or,
  arrayOverlaps,
} from "@outpost/database";

import { companyName } from "../domain/employerIdentity";
import { identity, titleKey, signature } from "../domain/postingIdentity";
import { normalize, frontendPattern, frontend, lower } from "../domain/postingNormalization";
import type { Database } from "../utils/database";
import { type Lookup, relinkEmployer } from "./employerIdentity.repository";

type Transaction = Pick<Database, "execute" | "select" | "update" | "insert">;

export type Opportunity = typeof opportunities.$inferSelect;
type JobRow = typeof jobs.$inferSelect;

function snapshot(row: JobRow): Role {
  return normalize({
    url: row.url ?? undefined,
    title: row.title,
    company: row.company,
    description: row.description,
    facts: row.facts,
    source: "Legacy" as const,
  });
}

export async function lockedIndex(
  tx: Transaction,
  batch: Role[],
  mode: "tracker" | "discovery" = "discovery",
) {
  // Serialize identity decisions across imports, saves and scheduled runs.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('outpost-index'))`);
  const byKey = new Map<string, Set<Opportunity>>();
  const keysFor = (row: Opportunity) =>
    mode === "tracker"
      ? row.identities
      : [...row.identities, signature(row.role), titleKey(row.role)];

  function put(row: Opportunity, previous?: Opportunity) {
    if (previous) {
      for (const key of keysFor(previous)) byKey.get(key)?.delete(previous);
    }
    for (const key of keysFor(row)) {
      const group = byKey.get(key) ?? new Set<Opportunity>();
      group.add(row);
      byKey.set(key, group);
    }
  }

  function find(keys: string[]) {
    return [...new Set(keys.flatMap((key) => [...(byKey.get(key) ?? [])]))];
  }
  const keys = batch.flatMap(identity);

  const normalizedTitle = sql`regexp_replace(lower(${opportunities.role}->>'title'), ${frontendPattern.source}, ${frontend}, 'g')`;
  const candidates = or(
    keys.length ? arrayOverlaps(opportunities.identities, keys) : undefined,
    mode === "tracker"
      ? undefined
      : inArray(
          normalizedTitle,
          batch.map((role) => lower(role.title)),
        ),
  );
  if (candidates)
    for (const row of await tx.select().from(opportunities).where(candidates)) put(row);
  return { put, find };
}

type Index = Awaited<ReturnType<typeof lockedIndex>>;

// Existing and seeded jobs are linked once, before the scheduler starts.
export async function indexExistingJobs(db: Database) {
  await db.transaction(async (tx) => {
    const missing = await tx
      .select({ job: jobs })
      .from(jobs)
      .leftJoin(opportunities, eq(jobs.id, opportunities.jobId))
      .where(isNull(opportunities.id));
    if (!missing.length) return;
    const entries = missing.map(({ job }) => ({ job, role: snapshot(job) }));
    const index = await lockedIndex(
      tx,
      entries.map((entry) => entry.role),
      "tracker",
    );
    for (const { job } of entries) await linkTracked(tx, index, job);
  });
}

export async function linkTracked(
  tx: Transaction,
  index: Index,
  job: JobRow,
  evidence: Pick<Role, "employerDomain"> = {},
) {
  const role = { ...snapshot(job), ...evidence };
  const keys = identity(role);
  const existing = index.find(keys).find((row) => !row.jobId);
  const fields = {
    review: "saved" as const,
    jobId: job.id,
    employerId: await relinkEmployer(tx, existing?.employerId, role),
  };
  if (existing) {
    await tx.update(opportunities).set(fields).where(eq(opportunities.id, existing.id));
    Object.assign(existing, fields);
  } else {
    const [stored] = await tx
      .insert(opportunities)
      .values({
        ...fields,
        role,
        identities: keys,
        sources: [job.source],
        firstSeen: job.createdAt,
        lastSeen: job.createdAt,
      })
      .returning();
    index.put(stored!);
  }
}

export async function remember(
  tx: Transaction,
  index: Index,
  role: Role,
  eligible: boolean,
  counts?: RunCounts,
  employer?: Lookup,
) {
  const keys = identity(role);
  const [first, second] = index.find(keys);
  if (second) return;
  const [same, other] = index.find([signature(role)]);
  // Text-only imports can acquire their first stable identity later.
  const prior = first ?? (!other && (!keys.length || !same?.identities.length) ? same : undefined);
  if (
    !prior &&
    same &&
    (!keys.length || !same.identities.length || same.role.facts?.location === role.facts?.location)
  )
    return;
  // A parent board may add a different introduction to the brand's listing.
  if (
    !prior &&
    role.origin &&
    index
      .find([titleKey(role)])
      .some(
        ({ role: other }) =>
          other.company !== role.company &&
          other.facts?.location === role.facts?.location &&
          [other.company, role.company].some((name) =>
            lower(role.title).endsWith(" - " + companyName(name)),
          ),
      )
  )
    return;
  const source = role.source ?? "Manual";
  const now = new Date();
  const previouslyKnown = prior && (prior.qualifiedAt || prior.review !== "unread");
  const keepPrior =
    prior && role.source !== "Direct" && (prior.role.source === "Direct" || !role.origin);
  const merged = keepPrior ? { ...prior.role, url: prior.role.url ?? role.url } : role;
  const changed =
    prior &&
    (prior.role.url !== merged.url ||
      prior.role.title !== merged.title ||
      prior.role.company !== merged.company);
  const changes = {
    role: merged,
    sources: [...new Set([...(prior?.sources ?? []), source])],
    identities: [...new Set([...(prior?.identities ?? []), ...keys])],
    lastSeen: now,
    employerId: await relinkEmployer(tx, prior?.employerId, role, employer),
    qualifiedAt: prior?.qualifiedAt ?? (eligible && !role.closed ? now : null),
    ...(changed && prior.availability === "open"
      ? { availability: "unknown" as const, checkedAt: null, evidence: null }
      : {}),
    ...(role.closed
      ? { availability: "closed" as const, checkedAt: now, evidence: "Source reports closure" }
      : {}),
  };
  const [stored] = prior
    ? await tx.update(opportunities).set(changes).where(eq(opportunities.id, prior.id)).returning()
    : await tx.insert(opportunities).values(changes).returning();
  if (!stored) throw Error("Could not store opportunity");
  index.put(stored, prior);
  if (counts) {
    if (stored.availability === "closed") counts.closed++;
    else if (!eligible) counts.excluded++;
    else if (previouslyKnown) counts.known++;
    else counts.new++;
  }
  return stored;
}

export async function review(db: Database, id: string, decision: Opportunity["review"]) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(opportunities)
      .where(eq(opportunities.id, id))
      .for("update");
    if (!row || row.jobId) return row;
    let jobId = null;
    if (decision === "saved") {
      const { title, description, company, url, source, facts } = row.role;
      const [saved] = await tx
        .insert(jobs)
        .values({ title, description, company, url, source, facts })
        .returning();
      jobId = saved!.id;
    }
    const [updated] = await tx
      .update(opportunities)
      .set({ review: decision, jobId })
      .where(eq(opportunities.id, id))
      .returning();
    return updated;
  });
}

export async function findOpportunity(db: Database, id: string, tracked = false) {
  const target = tracked ? opportunities.jobId : opportunities.id;
  const [row] = await db.select().from(opportunities).where(eq(target, id));
  return row;
}

export async function listOpportunities(db: Database, all: boolean) {
  const visible = and(
    eq(opportunities.review, "unread"),
    inArray(opportunities.availability, ["open", "unknown"]),
  );
  return db
    .select()
    .from(opportunities)
    .where(all ? undefined : visible)
    .orderBy(desc(opportunities.qualifiedAt));
}

export async function saveVerification(
  db: Database,
  row: Opportunity,
  result: Pick<Opportunity, "availability" | "evidence">,
) {
  const [updated] = await db
    .update(opportunities)
    .set({ ...result, checkedAt: new Date() })
    .where(and(eq(opportunities.id, row.id), eq(opportunities.role, row.role)))
    .returning();
  return updated;
}
