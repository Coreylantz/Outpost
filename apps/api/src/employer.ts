import {
  effectivePreference,
  hiringPlatform,
  siteDomain,
  type Choice,
  type EmployerRef,
  type EmployerProfile,
  type Role,
  type Sourced,
} from "@job-hunter/contracts";
import {
  and,
  arrayContains,
  employerIndustries,
  employers,
  eq,
  excludedCompanies,
  industries,
  inArray,
  isNull,
  jobs,
  ne,
  opportunities,
  or,
  sql,
} from "@job-hunter/database";
import type { Database } from "./opportunities";
const first = 0;
import { download } from "./import";
import type { EmployerFacts } from "./providers";

export function companyName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/^careers\.([\w-]+)\.(com|ca)$/, "$1")
    .replace(/\s+/g, " ")
    .replace(/,?\s+(inc|llc|ltd|corp|corporation)\.?$/, "")
    .trim();
}
type Transaction = Pick<Database, "select" | "insert" | "update">;

export const alias = ({ provider, id }: EmployerRef) => provider + ":" + id;
export function parseAlias(value: string) {
  const [provider = "", ...rest] = value.split(":");
  return { provider, id: rest.join(":") };
}

type Evidence = { domain: string | null; identities: string[] };
// Whether an employer's sourced evidence fits a role's. Differing domains, or a different ID
// from the same provider without a matching domain, mean different employers.
function fits(employer: Evidence, role: Role) {
  const { employerDomain: domain, employerRef: ref } = role;
  if (domain && employer.domain && employer.domain !== domain) return false;
  if (!ref || employer.identities.includes(alias(ref))) return true;
  if (domain && employer.domain === domain) return true;
  return !employer.identities.some((known) => parseAlias(known).provider === ref.provider);
}

const evidence = { id: employers.id, domain: employers.domain, identities: employers.identities };

// Identify an employer from a sourced domain, then a provider's own ID, then a name that fits
// exactly one employer. Posting URLs never identify an employer. `found` is an ID, undefined
// when a new employer is appropriate, or null when the evidence is ambiguous or conflicts.
// `decisive` means a recruiter flag, domain or ID settled it, so no earlier link can override it.
export async function findEmployer(tx: Transaction, role: Role) {
  if (role.viaRecruiter) return { found: null, decisive: true };
  const { employerDomain: domain, employerRef: ref } = role;
  const byDomain = domain
    ? await tx.select(evidence).from(employers).where(eq(employers.domain, domain))
    : [];
  const [byId] = ref
    ? await tx
        .select(evidence)
        .from(employers)
        .where(arrayContains(employers.identities, [alias(ref)]))
    : [];
  const [sameDomain, otherDomain] = byDomain;
  const decided = (found: string | null) => ({ found, decisive: true });
  if (otherDomain) return decided(null);
  if (sameDomain && byId && sameDomain.id !== byId.id) return decided(null);
  if (sameDomain) return decided(sameDomain.id);
  if (byId) return decided(fits(byId, role) ? byId.id : null);
  const named = await tx
    .select(evidence)
    .from(employers)
    .where(eq(employers.key, companyName(role.company)));
  const [match, other] = named.filter((employer) => fits(employer, role));
  return { found: other ? null : match?.id, decisive: false };
}

// A lookup already made for this role in the same transaction.
export type Lookup = Awaited<ReturnType<typeof findEmployer>>;

// Callers hold the identity lock, so a new employer cannot be created twice.
// A new employer starts neutral and never inherits another employer's choices.
export async function resolveEmployer(tx: Transaction, role: Role, lookup?: Lookup) {
  const { found } = lookup ?? (await findEmployer(tx, role));
  if (found === null) return null;
  return keepEvidence(tx, found ?? (await create(tx, role.company)), role);
}

// A role keeps its employer unless a domain or ID decides otherwise, or the employer's evidence
// no longer fits. This splits roles merged by name before identities were kept.
export async function relinkEmployer(
  tx: Transaction,
  known: string | null | undefined,
  role: Role,
  lookup?: Lookup,
) {
  const match = lookup ?? (await findEmployer(tx, role));
  if (match.decisive) return resolveEmployer(tx, role, match);
  const [employer] = known
    ? await tx.select(evidence).from(employers).where(eq(employers.id, known))
    : [];
  if (!employer || !fits(employer, role)) return resolveEmployer(tx, role, match);
  return keepEvidence(tx, employer.id, role);
}

// Keep a role's sourced domain and provider ID on its employer. A domain fills only an empty
// one, and an ID is kept unless it already names another employer.
async function keepEvidence(tx: Transaction, id: string, { employerDomain, employerRef }: Role) {
  if (employerDomain)
    await tx
      .update(employers)
      .set({ domain: employerDomain })
      .where(and(eq(employers.id, id), isNull(employers.domain)));
  if (employerRef) {
    const known = alias(employerRef);
    await tx
      .update(employers)
      .set({ identities: sql`array_append(${employers.identities}, ${known})` })
      .where(
        and(
          eq(employers.id, id),
          sql`not exists (select 1 from employers holder where ${known} = any(holder.identities))`,
        ),
      );
  }
  return id;
}

async function create(tx: Transaction, name: string) {
  const [row] = await tx
    .insert(employers)
    .values({ key: companyName(name), name })
    .returning({ id: employers.id });
  return row!.id;
}

// Roles stored before employers existed are linked at startup. Afterwards, a name
// exclusion that matches exactly one employer becomes that employer's exclusion.
export async function linkEmployers(db: Database) {
  await db.transaction(async (tx) => {
    const rows = await tx.select().from(opportunities).where(isNull(opportunities.employerId));
    for (const row of rows) {
      const employerId = await resolveEmployer(tx, row.role);
      if (employerId)
        await tx.update(opportunities).set({ employerId }).where(eq(opportunities.id, row.id));
    }
    const single = sql`(select key from employers group by key having count(*) = 1)`;
    await tx.execute(
      sql`update employers set preference = 'excluded' from excluded_companies where employers.key = excluded_companies.key and employers.key in ${single}`,
    );
    await tx.execute(
      sql`delete from excluded_companies where key in ${single} and key in (select key from employers where preference = 'excluded')`,
    );
  });
}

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

// Logos are small marks. The live sample was under one kilobyte.
const maxLogoBytes = 100_000;
const logoTypes = /^image\/(webp|png|jpeg|gif)$/;
// Bound untrusted source data. The live record listed five industries and a one-line tagline.
// Skip longer values rather than truncate them, which would corrupt a URL.
const maxIndustries = 20;
const maxValueLength = 500;

function publicSite(value?: string) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.port ||
    hiringPlatform(url.href)
  )
    return;
  return url.href.replace(/\/$/, "");
}

// Any source may suggest a logo. Download it through the guarded fetcher and keep a local copy.
async function cacheLogo(href?: string) {
  if (!href || !URL.canParse(href)) return;
  const image = await download(href, logoTypes, maxLogoBytes);
  if (image?.type) return { href, type: image.type, data: image.body.toString("base64") };
}

// Apply one source's facts. Fill gaps and refresh earlier values from the same lookup.
// Missing values never erase earlier evidence.
export async function refreshEmployer(db: Database, id: string, facts: EmployerFacts) {
  const { source } = facts;
  const retrievedAt = new Date().toISOString();
  const sourced = (value?: string): Sourced | undefined =>
    value?.trim() && value.length <= maxValueLength
      ? { value: value.trim(), source, retrievedAt }
      : undefined;
  const website = publicSite(facts.website);
  const logo = await cacheLogo(facts.logo).catch(() => undefined);
  const found: EmployerProfile = {
    website: sourced(website),
    overview: sourced(facts.overview),
    type: sourced(facts.types.join(", ")),
    logo: logo && { value: logo.href, source, retrievedAt },
  };
  // A sourced website is evidence of the employer's domain, not proof that it owns it.
  const domain = siteDomain(website);
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(employers).where(eq(employers.id, id)).for("update");
    if (!current) return;
    await tx
      .update(employers)
      .set({
        profile: { ...current.profile, ...JSON.parse(JSON.stringify(found)) },
        domain: current.domain ?? domain,
        ...(logo ? { logo: logo.data, logoType: logo.type } : {}),
      })
      .where(eq(employers.id, id));
    for (const name of facts.industries.slice(first, maxIndustries)) {
      const [industry] = await tx
        .insert(industries)
        .values({ name })
        .onConflictDoUpdate({ target: industries.name, set: { name } })
        .returning({ id: industries.id });
      const link = { source, retrievedAt: new Date(retrievedAt) };
      await tx
        .insert(employerIndustries)
        .values({ employerId: id, industryId: industry!.id, ...link })
        .onConflictDoUpdate({
          target: [employerIndustries.employerId, employerIndustries.industryId],
          set: link,
        });
    }
  });
}
