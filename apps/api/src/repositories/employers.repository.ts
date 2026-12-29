import { type Choice, effectivePreference } from "@outpost/contracts";
import {
  eq,
  inArray,
  employers,
  jobs,
  opportunities,
  sql,
  industries,
  employerIndustries,
  excludedCompanies,
  and,
  or,
  ne,
} from "@outpost/database";

import { companyName } from "../domain/employerIdentity";
import type { Database } from "../utils/database";

// Effective choices for employers affected by any preference or a name exclusion.
// A name exclusion excludes every employer with that name until it becomes an employer exclusion.
export async function employerChoices(db: Pick<Database, "select">) {
  const excluded = new Set((await db.select().from(excludedCompanies)).map((row) => row.key));
  const rows = await db
    .select({
      id: employers.id,
      key: employers.key,
      own: employers.preference,
      name: industries.name,
      preference: industries.preference,
    })
    .from(employers)
    .leftJoin(employerIndustries, eq(employerIndustries.employerId, employers.id))
    .leftJoin(industries, eq(industries.id, employerIndustries.industryId))
    .where(
      or(
        ne(employers.preference, "neutral"),
        ne(industries.preference, "neutral"),
        inArray(employers.key, [...excluded]),
      ),
    );
  const grouped = new Map<
    string,
    { key: string; own: Choice; industries: { name: string; preference: Choice }[] }
  >();
  for (const { id, key, own, name, preference } of rows) {
    const entry = grouped.get(id) ?? {
      key,
      own: excluded.has(key) ? "excluded" : own,
      industries: [],
    };
    if (name && preference) entry.industries.push({ name, preference });
    grouped.set(id, entry);
  }
  const byId = new Map<string, Choice>();
  for (const [id, { own, industries: classified }] of grouped)
    byId.set(id, effectivePreference(own, classified).preference);
  // A known employer is judged by its own choices. A role without one is checked only
  // against name exclusions, never another employer's choices.
  const isExcluded = (employerId: string | null | undefined, company: string) =>
    employerId ? byId.get(employerId) === "excluded" : excluded.has(companyName(company));
  return { byId, isExcluded };
}

export async function employerProfile(db: Pick<Database, "select">, id: string) {
  const [employer] = await db.select().from(employers).where(eq(employers.id, id));
  if (!employer) return;
  const [excluded] = await db
    .select()
    .from(excludedCompanies)
    .where(eq(excludedCompanies.key, employer.key));
  const classified = await db
    .select({
      id: industries.id,
      name: industries.name,
      preference: industries.preference,
      source: employerIndustries.source,
      retrievedAt: employerIndustries.retrievedAt,
    })
    .from(employerIndustries)
    .innerJoin(industries, eq(industries.id, employerIndustries.industryId))
    .where(eq(employerIndustries.employerId, id))
    .orderBy(industries.name);
  const roles = await db
    .select({
      id: opportunities.id,
      title: sql<string>`${opportunities.role}->>'title'`,
      review: opportunities.review,
      jobId: opportunities.jobId,
      stage: jobs.stage,
    })
    .from(opportunities)
    .leftJoin(jobs, eq(jobs.id, opportunities.jobId))
    .where(eq(opportunities.employerId, id))
    .orderBy(opportunities.firstSeen);
  const { key: _, identities: __, logo, logoType: ___, ...visible } = employer;
  return {
    ...visible,
    hasLogo: Boolean(logo),
    effective: effectivePreference(excluded ? "excluded" : employer.preference, classified),
    industries: classified,
    roles,
  };
}

// Exclusions are name rows plus excluded employers, so JH-18 clients keep working.
export async function listExclusions(db: Database) {
  const names = await db.select().from(excludedCompanies);
  const excludedEmployers = await db
    .select({ key: employers.key, company: employers.name })
    .from(employers)
    .where(eq(employers.preference, "excluded"));
  return [...names, ...excludedEmployers]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((row) => row.company);
}

export async function setExclusion(db: Database, company: string, excluded: boolean) {
  const key = companyName(company);
  const known = eq(employers.key, key);
  if (excluded) {
    const [employer] = await db
      .update(employers)
      .set({ preference: "excluded" })
      .where(known)
      .returning();
    if (!employer)
      await db.insert(excludedCompanies).values({ key, company }).onConflictDoNothing();
  } else {
    await db
      .update(employers)
      .set({ preference: "neutral" })
      .where(and(known, eq(employers.preference, "excluded")));
    await db.delete(excludedCompanies).where(eq(excludedCompanies.key, key));
  }
}

export async function findEmployerById(db: Database, id: string) {
  const [row] = await db.select().from(employers).where(eq(employers.id, id));
  return row;
}

export async function updateIndustryPreference(db: Database, id: string, preference: Choice) {
  const [row] = await db
    .update(industries)
    .set({ preference })
    .where(eq(industries.id, id))
    .returning({ id: industries.id, preference: industries.preference });
  return row;
}

// A direct employer preference replaces the name exclusion for that employer.
export async function updateEmployerPreference(db: Database, id: string, preference: Choice) {
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(employers)
      .set({ preference })
      .where(eq(employers.id, id))
      .returning({ id: employers.id, key: employers.key, preference: employers.preference });
    if (updated) await tx.delete(excludedCompanies).where(eq(excludedCompanies.key, updated.key));
    return updated;
  });
}
