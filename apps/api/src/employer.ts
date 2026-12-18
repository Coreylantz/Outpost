import {
  effectivePreference,
  hiringPlatform,
  type Choice,
  type EmployerProfile,
  type Role,
  type Sourced,
} from "@job-hunter/contracts";
import {
  employerIndustries,
  employers,
  eq,
  excludedCompanies,
  industries,
  isNull,
  jobs,
  ne,
  opportunities,
  or,
  sql,
} from "@job-hunter/database";
import type { Database } from "./opportunities";
import { isRecord, readBody, readPage } from "./providers";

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

// A confirmed domain identifies one employer. Otherwise use the exact normalized name.
// Recruiters and hiring platforms never establish identity.
export async function resolveEmployer(tx: Transaction, role: Role) {
  if (role.viaRecruiter) return null;
  const host = employerHost(role);
  if (host) {
    const sameDomain = await tx
      .select({ id: employers.id })
      .from(employers)
      .where(
        sql`${employers.domain} = ${host} or right(${host}, length(${employers.domain}) + 1) = '.' || ${employers.domain}`,
      );
    const [only, other] = sameDomain;
    if (only && !other) return only.id;
  }
  const [row] = await tx
    .insert(employers)
    .values({ key: companyName(role.company), name: role.company, providerSlug: role.companySlug })
    .onConflictDoUpdate({
      target: employers.key,
      set: { providerSlug: sql`coalesce(${employers.providerSlug}, excluded.provider_slug)` },
    })
    .returning({ id: employers.id });
  return row!.id;
}

// Roles stored before employers existed are linked at startup.
// Name exclusions that match a known employer become employer blocks.
export async function linkEmployers(db: Database) {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`update employers set preference = 'blocked' from excluded_companies where employers.key = excluded_companies.key`,
    );
    await tx.execute(
      sql`delete from excluded_companies using employers where employers.key = excluded_companies.key`,
    );
    const rows = await tx.select().from(opportunities).where(isNull(opportunities.employerId));
    for (const row of rows) {
      const employerId = await resolveEmployer(tx, row.role);
      if (employerId)
        await tx.update(opportunities).set({ employerId }).where(eq(opportunities.id, row.id));
    }
  });
}

// Effective choices for employers affected by any preference, plus name exclusions.
export async function employerChoices(db: Pick<Database, "select">) {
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
    .where(or(ne(employers.preference, "neutral"), ne(industries.preference, "neutral")));
  const grouped = new Map<
    string,
    { key: string; own: Choice; industries: { name: string; preference: Choice }[] }
  >();
  for (const { id, key, own, name, preference } of rows) {
    const entry = grouped.get(id) ?? { key, own, industries: [] };
    if (name && preference) entry.industries.push({ name, preference });
    grouped.set(id, entry);
  }
  const byId = new Map<string, Choice>();
  const blockedKeys = new Set((await db.select().from(excludedCompanies)).map((row) => row.key));
  for (const [id, { key, own, industries: classified }] of grouped) {
    const { preference } = effectivePreference(own, classified);
    byId.set(id, preference);
    if (preference === "blocked") blockedKeys.add(key);
  }
  return { byId, blockedKeys };
}

export async function employerProfile(db: Pick<Database, "select">, id: string) {
  const [employer] = await db.select().from(employers).where(eq(employers.id, id));
  if (!employer) return;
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
  const { key: _, providerSlug: __, logo, logoType: ___, ...visible } = employer;
  return {
    ...visible,
    hasLogo: Boolean(logo),
    effective: effectivePreference(employer.preference, classified),
    industries: classified,
    roles,
  };
}

const freeHire = "https://freehire.me/api/v1/";
const logoHost = "logo.freehire.me";
// Logos are small marks. The live sample was under one kilobyte.
const maxLogoBytes = 100_000;
const logoTypes = new Set(["image/webp", "image/png", "image/jpeg", "image/gif"]);
// Match the search request limit.
const timeoutMs = 10_000;
// Bound untrusted provider data. The live record listed five industries and a one-line tagline.
// Skip longer values rather than truncate them, which would corrupt a URL.
const maxIndustries = 20;
const first = 0;
const maxValueLength = 500;
const unavailable = "Profile unavailable";

async function getJson(url: string) {
  const options = { redirect: "error", signal: AbortSignal.timeout(timeoutMs) } as const;
  const { data } = await readPage(
    await fetch(url, { ...options, headers: { accept: "application/json" } }),
  );
  if (!isRecord(data)) throw Error(unavailable);
  return data;
}
const words = (slug: string) => {
  const text = slug.replace(/[-_]+/g, " ").trim();
  return text.replace(/^./, (first) => first.toUpperCase());
};
const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
function publicSite(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return;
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

// Only the provider's own logo proxy, over HTTPS, without redirects.
async function fetchLogo(slug: unknown) {
  if (typeof slug !== "string") return;
  const job = await getJson(freeHire + "jobs/" + encodeURIComponent(slug));
  const href = job.company_logo;
  if (typeof href !== "string" || !URL.canParse(href)) return;
  const url = new URL(href);
  if (url.protocol !== "https:" || url.hostname !== logoHost || url.port || url.username) return;
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
  const type = response.headers.get("content-type")?.split(";").shift() ?? "";
  if (!logoTypes.has(type)) {
    await response.body?.cancel();
    return;
  }
  return { href, type, data: (await readBody(response, maxLogoBytes)).toString("base64") };
}

// Fill gaps and refresh provider values. Missing values never erase earlier evidence.
export async function refreshEmployer(db: Database, id: string, slug: string) {
  const source = freeHire + "companies/" + encodeURIComponent(slug) + "?limit=1";
  const data = await getJson(source);
  const company = isRecord(data.company) ? data.company : {};
  if (company.slug !== slug) throw Error(unavailable);
  const retrievedAt = new Date().toISOString();
  const sourced = (value: unknown): Sourced | undefined =>
    typeof value === "string" && value.trim() && value.length <= maxValueLength
      ? { value: value.trim(), source, retrievedAt }
      : undefined;
  const info = isRecord(company.company_info) ? company.company_info : {};
  const website = publicSite(info.website);
  const [job] = Array.isArray(data.jobs) ? data.jobs.filter(isRecord) : [];
  const logo = await fetchLogo(job?.public_slug).catch(() => undefined);
  const found: EmployerProfile = {
    website: sourced(website),
    overview: sourced(company.tagline),
    type: sourced(strings(company.company_types).map(words).join(", ")),
    logo: logo && {
      value: logo.href,
      source: freeHire + "jobs/" + String(job?.public_slug),
      retrievedAt,
    },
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
    for (const name of strings(company.industries).slice(first, maxIndustries).map(words)) {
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
