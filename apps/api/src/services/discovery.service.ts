import {
  type Preferences,
  type Role,
  type RunCounts,
  manualImport,
  posting,
} from "@outpost/contracts";

import { matches } from "../domain/jobMatching";
import { normalize, fingerprint } from "../domain/postingNormalization";
import { minuteMs, dueSlot } from "../domain/scheduling";
import { pageSize, searchProvider } from "../integrations/freeHire";
import { importPosting } from "../integrations/postingImporter";
import {
  storePreferences,
  qualifyOpportunities,
  profile,
  checkRun,
  recordRun,
} from "../repositories/discovery.repository";
import { findEmployer } from "../repositories/employerIdentity.repository";
import { employerChoices } from "../repositories/employers.repository";
import { lockedIndex, remember } from "../repositories/opportunities.repository";
import type { Database } from "../utils/database";
import { enabled } from "./integrations.service";

// Three pages covered the 55-record live sample and bound free-source traffic
// and worst-case wait time even if the provider ignores the offset.
const maxPages = 3;
const firstOffset = 0;

export { profile, listRuns } from "../repositories/discovery.repository";

export async function saveProfile(db: Database, preferences: Preferences) {
  await db.transaction(async (tx) => {
    const candidates = await storePreferences(tx, preferences);
    const { isExcluded } = await employerChoices(tx);
    const ids = candidates
      .filter(
        ({ role, employerId }) =>
          !isExcluded(employerId, role.company) && matches(role, preferences),
      )
      .map((row) => row.id);
    await qualifyOpportunities(tx, ids);
  });
}

export async function runDiscovery(
  db: Database,
  trigger: "manual" | "scheduled",
  now = new Date(),
) {
  const criteria = await profile(db);
  if (!criteria) return { error: "Save discovery preferences first." };
  const scheduled = trigger === "scheduled";
  const slot = scheduled ? dueSlot(now, criteria.schedule) : undefined;
  if (scheduled && !slot) return;
  if (!(await enabled(db, "FreeHire"))) return { error: "Enable FreeHire first." };
  return db.transaction(async (tx) => {
    const permission = await checkRun(tx, scheduled, slot, now);
    if (permission === "skip") return;
    if (permission !== "ready") return permission;
    const counts: RunCounts = {
      fetched: 0,
      new: 0,
      known: 0,
      excluded: 0,
      closed: 0,
      unresolved: 0,
    };
    const query = [...criteria.roles, ...criteria.keywords].join(" ");
    const found = [];
    let failed = false;
    try {
      for (let offset = firstOffset; offset < maxPages * pageSize; offset += pageSize) {
        if (!(await enabled(tx, "FreeHire"))) throw Error("Disabled");
        const page = await searchProvider({
          provider: "FreeHire",
          query,
          profile: criteria,
          offset,
        });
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
        const stored = await remember(tx, index, role, matches(role, criteria), counts, employer);
        if (!stored) counts.unresolved++;
      }
    }
    return recordRun(tx, trigger, now, failed, slot, counts);
  });
}

export function startScheduler(db: Database) {
  const tick = () =>
    void runDiscovery(db, "scheduled").catch(() => console.error("Scheduled discovery failed"));
  tick();
  return setInterval(tick, minuteMs).unref();
}

export async function importOpportunity(
  db: Database,
  input: ReturnType<typeof manualImport.parse>,
) {
  let role: Role | undefined;
  if ("text" in input) {
    const [title, company, ...body] = input.text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const result = posting.partial({ url: true }).safeParse({
      title,
      company,
      description: body.join("\n"),
      url: input.url,
      source: "Paste",
    });
    if (result.success) role = result.data;
  } else if ("title" in input) role = { ...input, source: "Manual" };
  else if (await enabled(db, "Direct")) {
    const result = await importPosting(input.url).catch(() => undefined);
    if (result) role = { ...result, source: "Direct" };
  }
  if (!role) return "unreadable";
  const candidate = normalize({ ...role, fingerprint: fingerprint(role.description) });
  return db.transaction(async (tx) =>
    remember(tx, await lockedIndex(tx, [candidate]), candidate, true),
  );
}
