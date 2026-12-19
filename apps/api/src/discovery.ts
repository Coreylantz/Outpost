import {
  afternoonSearchHour as afternoonHour,
  morningSearchHour as morningHour,
  preferences,
  type providers,
  type RunCounts,
  type Preferences,
} from "@job-hunter/contracts";
import {
  opportunities,
  and,
  isNull,
  inArray,
  eq,
  integrationSettings,
  profiles,
  runs,
  sql,
  desc,
} from "@job-hunter/database";
import { employerChoices, findEmployer } from "./employer";
import { lockedIndex, matches, remember, type Database } from "./opportunities";
import { searchProvider, pageSize } from "./providers";

const owner = "owner";
export async function profile(db: Database) {
  const [saved] = await db.select().from(profiles).where(eq(profiles.id, owner));
  return saved ? preferences.parse(saved.preferences) : null;
}
export async function saveProfile(db: Database, preferences: Preferences) {
  await db.transaction(async (tx) => {
    const data = { id: owner, preferences };
    await tx.insert(profiles).values(data).onConflictDoUpdate({ target: profiles.id, set: data });
    // Changing criteria can qualify a role that has already left the feed.
    const candidates = await tx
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
    const { isExcluded } = await employerChoices(tx);
    const ids = candidates
      .filter(
        ({ role, employerId }) =>
          !isExcluded(employerId, role.company) && matches(role, preferences),
      )
      .map((row) => row.id);
    if (ids.length)
      await tx
        .update(opportunities)
        .set({ qualifiedAt: new Date() })
        .where(inArray(opportunities.id, ids));
  });
}
export async function enabled(
  db: Pick<Database, "select">,
  name: "Direct" | (typeof providers)[number],
) {
  const [entry] = await db
    .select()
    .from(integrationSettings)
    .where(eq(integrationSettings.name, name));
  return entry?.enabled ?? name === "Direct";
}

const toronto = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});
export function dueSlot(now: Date, schedule: Preferences["schedule"]) {
  if (schedule === "paused") return;
  const { year, month, day, hour } = Object.fromEntries(
    toronto.formatToParts(now).map((p) => [p.type, p.value]),
  );
  const localDay = new Date(year + "-" + month + "-" + day + "T00:00:00Z");
  const beforeMorning = Number(hour) < morningHour;
  const yesterday = 1;
  if (beforeMorning) localDay.setUTCDate(localDay.getUTCDate() - yesterday);
  const afternoon = schedule === "twice" && (beforeMorning || Number(hour) >= afternoonHour);
  const hourDigits = 2;
  const dueHour = afternoon ? afternoonHour : morningHour;
  return (
    localDay.toISOString().split("T").shift() + "-" + String(dueHour).padStart(hourDigits, "0")
  );
}
// Three pages covered the 55-record live sample and bound free-source traffic
// and worst-case wait time even if the provider ignores the offset.
const maxPages = 3;
const firstOffset = 0;
const minuteMs = 60_000;
// Retry a missed slot within the hour while limiting outages to two attempts per hour.
const retryMinutes = 30;
const retryMs = retryMinutes * minuteMs;
const latestRun = 1;
// Keep the existing ten-per-minute limit for a single local owner, including failures.
const manualRunsPerMinute = 10;
export async function runDiscovery(
  db: Database,
  trigger: "manual" | "scheduled",
  now = new Date(),
) {
  const p = await profile(db);
  if (!p) return { error: "Save discovery preferences first." };
  const scheduled = trigger === "scheduled";
  const slot = scheduled ? dueSlot(now, p.schedule) : undefined;
  if (scheduled && !slot) return;
  if (!(await enabled(db, "FreeHire"))) return { error: "Enable FreeHire first." };
  return db.transaction(async (tx) => {
    const lock = await tx.execute(
      sql`select pg_try_advisory_xact_lock(hashtext('job-hunter-run')) as acquired`,
    );
    if (!lock.rows.at(firstOffset)?.acquired) return { running: true };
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
      if (done) return;
      const [last] = await tx
        .select()
        .from(runs)
        .where(eq(runs.trigger, "scheduled"))
        .orderBy(desc(runs.startedAt))
        .limit(latestRun);
      if (last?.status === "failed" && now.getTime() - last.startedAt.getTime() < retryMs) return;
    }
    const counts: RunCounts = {
      fetched: 0,
      new: 0,
      known: 0,
      excluded: 0,
      closed: 0,
      unresolved: 0,
    };
    const query = [...p.roles, ...p.keywords].join(" ");
    const found = [];
    let failed = false;
    try {
      for (let offset = firstOffset; offset < maxPages * pageSize; offset += pageSize) {
        if (!(await enabled(tx, "FreeHire"))) throw Error("Disabled");
        const page = await searchProvider({ provider: "FreeHire", query, profile: p, offset });
        counts.fetched += page.received;
        counts.unresolved += page.received - page.roles.length;
        found.push(...page.roles);
        if (page.received < pageSize) break;
      }
    } catch {
      failed = true;
    }
    if (!failed && found.length) {
      const index = await lockedIndex(tx, found);
      // Skip known exclusions before storing roles or making any follow-up request.
      const { isExcluded } = await employerChoices(tx);
      for (const role of found) {
        const employer = await findEmployer(tx, role);
        if (isExcluded(employer.found, role.company)) {
          counts.excluded++;
          continue;
        }
        if (!role.origin || !role.externalId) {
          counts.unresolved++;
          continue;
        }
        const stored = await remember(tx, index, role, matches(role, p), counts, employer);
        if (!stored) counts.unresolved++;
      }
    }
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
  });
}

export function startScheduler(db: Database) {
  const tick = () =>
    void runDiscovery(db, "scheduled").catch(() => console.error("Scheduled discovery failed"));
  tick();
  return setInterval(tick, minuteMs).unref();
}
