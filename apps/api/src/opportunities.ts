import { normalizeUrl, type Preferences, type Role, type RunCounts } from "@job-hunter/contracts";
import {
  or,
  inArray,
  arrayOverlaps,
  eq,
  isNull,
  jobs,
  opportunities,
  sql,
  type connect,
} from "@job-hunter/database";
import { attachAlias, companyName, resolveEmployer, type Lookup } from "./employer";
import { normalize } from "./normalize";
import { fingerprint } from "./providers";

export type Database = ReturnType<typeof connect>;
type Transaction = Pick<Database, "execute" | "select" | "update" | "insert">;
export type Opportunity = typeof opportunities.$inferSelect;
type JobRow = typeof jobs.$inferSelect;
const frontendPattern = /front[ -]end/g;
const frontend = "frontend";
const lower = (value: string) => value.trim().toLowerCase().replace(frontendPattern, frontend);
type Criteria = NonNullable<Preferences["preferred"]>;
function evidence(role: Role, criteria: Criteria) {
  const { title, facts } = role;
  const { seniority, location, workMode, compensation } = facts ?? {};
  const level = seniority ?? title.match(/\b(junior|senior|staff|principal|intern)\b/i)?.shift();
  const annual =
    compensation?.currency.toUpperCase() === "CAD" &&
    /^(year|yearly|annual)$/i.test(compensation.period);
  return {
    roles: criteria.roles?.some(
      (r) => lower(title).includes(lower(r)) || lower(facts?.category ?? "") === lower(r),
    ),
    seniority: level ? criteria.seniority?.some((s) => lower(s) === lower(level)) : undefined,
    locations: location
      ? criteria.locations?.some((l) => lower(location).includes(lower(l)))
      : undefined,
    workModes: workMode ? criteria.workModes?.some((m) => lower(m) === lower(workMode)) : undefined,
    minimumAnnualCad:
      annual && criteria.minimumAnnualCad
        ? compensation.maximum >= criteria.minimumAnnualCad
        : undefined,
  };
}
function searchable(role: Role) {
  const { facts } = role;
  return lower(
    [
      role.title,
      role.description,
      ...(facts?.skills ?? []),
      ...(facts?.requirements ?? []),
      ...(facts?.responsibilities ?? []),
    ].join(" "),
  );
}
export function matches(role: Role, p: Preferences) {
  const { location = "", workMode = "" } = role.facts ?? {};
  const result = evidence(role, p);
  if (!result.roles || result.minimumAnnualCad === false) return false;
  if (p.seniority.length && result.seniority === false) return false;
  if (p.workModes.length && result.workModes === false) return false;
  if (p.remoteCanada && /\b(outside|except|excluding)\b[^,;]*\bcanada\b/i.test(location))
    return false;
  const remote =
    p.remoteCanada && lower(workMode) === "remote" && /\bcanada\b|^ca$/i.test(location);
  if (p.locations.length && result.locations === false && !remote) return false;
  const text = searchable(role);
  if (p.excludedKeywords.some((k) => text.includes(lower(k)))) return false;
  return p.requiredKeywords.every((k) => text.includes(lower(k)));
}

export function preferenceMatches(role: Role, p?: Preferences) {
  const text = searchable(role);
  const matchedKeywords = p?.keywords.filter((k) => text.includes(lower(k))) ?? [];
  const matchedPreferences = Object.entries(evidence(role, p?.preferred ?? {}))
    .filter(([, match]) => match)
    .map(([key]) => key);
  return { matchedKeywords, matchedPreferences };
}
function identity(role: Role) {
  const keys = [];
  const requisition = role.externalId?.match(/REQ-?\d+/i)?.shift();
  if (requisition && role.fingerprint)
    keys.push(JSON.stringify([companyName(role.company), requisition, role.fingerprint]));
  if (role.origin && role.externalId) keys.push(JSON.stringify([role.origin, role.externalId]));
  if (role.url) {
    const url = new URL(normalizeUrl(role.url));
    if (url.hostname === "boards.greenhouse.io") url.hostname = "job-boards.greenhouse.io";
    if (url.hostname === "job-boards.greenhouse.io") {
      url.search = "";
      url.hash = "";
    }
    keys.push(url.href.replace(/\/$/, ""));
  }
  return keys;
}

const titleKey = (role: Role) => "title:" + lower(role.title);
function signature(role: Role) {
  return (
    "content:" +
    JSON.stringify([
      companyName(role.company),
      lower(role.title),
      role.fingerprint ?? fingerprint(role.description),
    ])
  );
}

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
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('job-hunter-index'))`);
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
    for (const { job, role } of entries) await linkTracked(tx, index, job, role);
  });
}

export async function linkTracked(
  tx: Transaction,
  index: Index,
  job: JobRow,
  role = snapshot(job),
) {
  const keys = identity(role);
  const existing = index.find(keys).find((row) => !row.jobId);
  const fields = {
    review: "saved" as const,
    jobId: job.id,
    employerId: existing?.employerId ?? (await resolveEmployer(tx, role)),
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

// Resolve from the incoming role, which carries the provider's ID even when its text is not kept.
// A role linked before provider IDs were stored gains that ID when it is seen again.
async function linkEmployer(
  tx: Transaction,
  known: string | null | undefined,
  role: Role,
  employer?: Lookup,
) {
  if (!known) return resolveEmployer(tx, role, employer);
  if (role.employerRef) await attachAlias(tx, known, role.employerRef);
  return known;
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
    employerId: await linkEmployer(tx, prior?.employerId, role, employer),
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
