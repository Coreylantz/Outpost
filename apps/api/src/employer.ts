import {
  effectivePreference,
  hiringPlatform,
  type Choice,
  type EmployerRef,
  type EmployerProfile,
  type Role,
  type Sourced,
} from "@job-hunter/contracts";
import {
  and,
  arrayContains,
  not,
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
  type SQL,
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

function employerHost(role: Role) {
  if (!role.url || !URL.canParse(role.url) || hiringPlatform(role.url)) return;
  return new URL(role.url).hostname.replace(/^www\./, "");
}

export const alias = ({ provider, id }: EmployerRef) => provider + ":" + id;
export function parseAlias(value: string) {
  const [provider = "", ...rest] = value.split(":");
  return { provider, id: rest.join(":") };
}

// True when the employer already has a different ID from the same provider.
const otherIdFrom = (ref: EmployerRef) =>
  sql`exists (select 1 from unnest(${employers.identities}) as known where split_part(known, ':', 1) = ${ref.provider} and known <> ${alias(ref)})`;

async function only(tx: Transaction, where?: SQL) {
  const [match, other] = await tx.select({ id: employers.id }).from(employers).where(where);
  return match && !other ? match.id : undefined;
}

// Identify an employer by a provider's own ID, then one confirmed domain, then the exact
// normalized name. A different ID from the same provider means a different employer.
// Returns null when identity cannot be established, such as a recruiter or a shared name.
export async function findEmployer(tx: Transaction, role: Role) {
  if (role.viaRecruiter) return null;
  const ref = role.employerRef;
  const compatible = ref ? not(otherIdFrom(ref)) : undefined;
  const known = ref && (await only(tx, arrayContains(employers.identities, [alias(ref)])));
  if (known) return known;
  const host = employerHost(role);
  const domain =
    host &&
    (await only(
      tx,
      and(
        sql`(${employers.domain} = ${host} or right(${host}, length(${employers.domain}) + 1) = '.' || ${employers.domain})`,
        compatible,
      ),
    ));
  if (domain) return domain;
  const named = await tx
    .select({ id: employers.id })
    .from(employers)
    .where(and(eq(employers.key, companyName(role.company)), compatible));
  const [match, other] = named;
  return other ? null : match?.id;
}

// A lookup already made for this role in the same transaction.
export type Lookup = { found: Awaited<ReturnType<typeof findEmployer>> };
// Callers hold the identity lock, so a new employer cannot be created twice.
export async function resolveEmployer(tx: Transaction, role: Role, lookup?: Lookup) {
  const { found } = lookup ?? { found: await findEmployer(tx, role) };
  if (found === null) return null;
  const id = found ?? (await create(tx, role.company));
  if (role.employerRef) await attachAlias(tx, id, role.employerRef);
  return id;
}

// Keep a provider's ID unless it already names another employer or conflicts with this one.
export async function attachAlias(tx: Transaction, id: string, ref: EmployerRef) {
  const known = alias(ref);
  await tx
    .update(employers)
    .set({ identities: sql`array_append(${employers.identities}, ${known})` })
    .where(
      and(
        eq(employers.id, id),
        not(otherIdFrom(ref)),
        sql`not exists (select 1 from employers holder where ${known} = any(holder.identities))`,
      ),
    );
}

async function create(tx: Transaction, name: string) {
  const [row] = await tx
    .insert(employers)
    .values({ key: companyName(name), name })
    .returning({ id: employers.id });
  return row!.id;
}

// Roles stored before employers existed are linked at startup. Afterwards, a name
// exclusion that matches exactly one employer becomes that employer's block.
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
      sql`update employers set preference = 'blocked' from excluded_companies where employers.key = excluded_companies.key and employers.key in ${single}`,
    );
    await tx.execute(
      sql`delete from excluded_companies where key in ${single} and key in (select key from employers where preference = 'blocked')`,
    );
  });
}

// Effective choices for employers affected by any preference or a name exclusion.
// A name exclusion blocks every employer with that name until it becomes an employer block.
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
      own: excluded.has(key) ? "blocked" : own,
      industries: [],
    };
    if (name && preference) entry.industries.push({ name, preference });
    grouped.set(id, entry);
  }
  const byId = new Map<string, Choice>();
  const blockedKeys = new Set(excluded);
  for (const [id, { key, own, industries: classified }] of grouped) {
    const { preference } = effectivePreference(own, classified);
    byId.set(id, preference);
    if (preference === "blocked") blockedKeys.add(key);
  }
  // A known employer is judged by its own choices. Only roles without one fall back to names.
  const blocked = (employerId: string | null | undefined, company: string) =>
    employerId ? byId.get(employerId) === "blocked" : blockedKeys.has(companyName(company));
  return { byId, blocked };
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
    effective: effectivePreference(excluded ? "blocked" : employer.preference, classified),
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
  const domain = website && new URL(website).hostname.replace(/^www\./, "");
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(employers).where(eq(employers.id, id)).for("update");
    if (!current) return;
    const [claimed] = domain
      ? await tx.select({ id: employers.id }).from(employers).where(eq(employers.domain, domain))
      : [];
    await tx
      .update(employers)
      .set({
        profile: { ...current.profile, ...JSON.parse(JSON.stringify(found)) },
        domain: current.domain ?? (claimed ? null : domain),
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
