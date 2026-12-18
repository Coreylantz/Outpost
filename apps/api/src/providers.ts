import { createHash } from "node:crypto";
import { normalize } from "./normalize";
import {
  intermediary,
  postingId,
  posting,
  type DiscoveryQuery,
  type providers,
  type Role,
  type Preferences,
} from "@job-hunter/contracts";

// Bound each page, including decoded response bytes.
export const pageSize = 20;
const maxBytes = 2_000_000;
const timeoutMs = 10_000;
const unavailable = "Search unavailable";

export async function readBody(response: Response, limit = maxBytes) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error(unavailable);
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > limit) throw new Error(unavailable);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function readPage(response: Response) {
  return JSON.parse((await readBody(response)).toString()) as Record<string, unknown>;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// Verified 2026-12-17 via the employer page's Apply href (Workday URL + /apply).
// The public page and ATS use different IDs. Match the entire posting URL to avoid
// saving the same role twice when it is already tracked under its careers link.
const employerPages = new Map([
  [
    "https://clio.wd3.myworkdayjobs.com/ClioCareerSite/job/Toronto/Senior-Software-Developer--Grow_REQ-1507",
    "https://www.clio.com/about/careers/job_posting-3-6783/",
  ],
]);

function freeHireLink(row: Record<string, unknown>) {
  const external = typeof row.external_id === "string" ? row.external_id : "";
  const board =
    row.source === "greenhouse" && external.match(/^(?<company>[a-z0-9_-]+):(?<job>\d+)$/i)?.groups;
  if (board) return "https://job-boards.greenhouse.io/" + board.company + "/jobs/" + board.job;
  const id = external.match(/^globalcareers-atlassian\.icims\.com:(?<id>\d+)$/)?.groups?.id;
  if (id) return "https://www.atlassian.com/company/careers/details/" + id;
  const hosted = external.match(/^(?<board>[a-z0-9_%.-]+):(?<id>[a-z0-9-]+)$/i)?.groups;
  if (hosted && postingId.safeParse(hosted.id).success) {
    if (row.source === "ashby") return "https://jobs.ashbyhq.com/" + hosted.board + "/" + hosted.id;
    if (row.source === "lever") return "https://jobs.lever.co/" + hosted.board + "/" + hosted.id;
  }
  if (typeof row.url === "string" && row.url) return employerPages.get(row.url) ?? row.url;
  if (/^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/[\w-]+:\/job\/[\w%/-]+$/i.test(external)) {
    const workday = "https://" + external.replace(":", "");
    return employerPages.get(workday) ?? workday;
  }
  return row.apply_url;
}

// What any source can say about an employer. The employer service validates every value.
export type EmployerFacts = {
  source: string;
  website?: string;
  overview?: string;
  types: string[];
  industries: string[];
  logo?: string;
};
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
// FreeHire uses slugs such as "software-development".
const words = (slug: string) =>
  slug
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/^./, (letter) => letter.toUpperCase());
const freeHireApi = "https://freehire.me/api/v1/";
async function getJson(url: string) {
  const options = { redirect: "error", signal: AbortSignal.timeout(timeoutMs) } as const;
  const response = await fetch(url, { ...options, headers: { accept: "application/json" } });
  const { data } = await readPage(response);
  if (!isRecord(data)) throw Error(unavailable);
  return data;
}
async function freeHireEmployer(id: string): Promise<EmployerFacts> {
  const source = freeHireApi + "companies/" + encodeURIComponent(id) + "?limit=1";
  const data = await getJson(source);
  const company = isRecord(data.company) ? data.company : {};
  if (company.slug !== id) throw Error(unavailable);
  const info = isRecord(company.company_info) ? company.company_info : {};
  // FreeHire serves a logo only on job records.
  const [job] = Array.isArray(data.jobs) ? data.jobs.filter(isRecord) : [];
  const slug = text(job?.public_slug);
  const detail = slug
    ? await getJson(freeHireApi + "jobs/" + encodeURIComponent(slug)).catch(() => ({}))
    : {};
  return {
    source,
    website: text(info.website),
    overview: text(company.tagline),
    types: strings(company.company_types).map(words),
    industries: strings(company.industries).map(words),
    logo: text((detail as Record<string, unknown>).company_logo),
  };
}
// Sources that can describe an employer from their own ID for it.
export const employerLookups: Partial<
  Record<(typeof providers)[number], (id: string) => Promise<EmployerFacts>>
> = { FreeHire: freeHireEmployer };

export function fingerprint(text: string) {
  return createHash("sha256").update(text.toLowerCase().replace(/\s+/g, " ").trim()).digest("hex");
}

// Only roles with a direct FreeHire category mapping can narrow the feed.
// A mixed or free-form profile must keep the full text search.
const freeHireCategories = new Set(["frontend", "backend", "fullstack", "mobile", "devops"]);
const employerSources = ["ats", "company"];
type ProviderSearch = DiscoveryQuery & {
  provider: (typeof providers)[number];
  profile: Pick<Preferences, "roles" | "seniority">;
  offset?: number;
};
export async function searchProvider({ provider, query, profile, offset }: ProviderSearch) {
  if (provider !== "FreeHire") throw Error(unavailable);
  const url = new URL("https://freehire.me/api/v1/agent/jobs/search");
  url.search = new URLSearchParams({
    q: query,
    countries: "CA",
    description_format: "text",
    limit: String(pageSize),
  }).toString();

  for (const source of employerSources) url.searchParams.append("source_type", source);
  if (profile.roles.every((role) => freeHireCategories.has(role)))
    for (const role of profile.roles) url.searchParams.append("category", role);
  for (const level of profile.seniority) url.searchParams.append("seniority", level);
  if (offset) url.searchParams.set("offset", String(offset));
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const { data } = await readPage(response);
  if (!Array.isArray(data)) throw Error(unavailable);
  const roles: Role[] = [];
  const start = 0;
  const records = data.slice(start, pageSize);
  for (const row of records) {
    if (!isRecord(row)) continue;
    const enrichment = isRecord(row.enrichment) ? row.enrichment : {};
    const candidate = freeHireLink(row);
    const parsed = posting.partial({ url: true }).safeParse({
      title: row.title,
      company: row.company,
      description: row.description,
      source: provider,
      url: candidate || undefined,
    });
    if (!parsed.success) continue;
    const item = parsed.data;
    const requirements = Array.isArray(enrichment.requirements)
      ? enrichment.requirements.filter(isRecord).map((r) => r.text)
      : undefined;
    const normalized = normalize(item, {
      location: row.location,
      workMode: row.work_mode,
      employment: row.employment_type,
      skills: row.skills,
      requirements,
    });
    const trusted =
      typeof row.source_type === "string" && employerSources.includes(row.source_type);
    const origin = trusted && typeof row.source === "string" ? row.source : undefined;
    const externalId = typeof row.external_id === "string" ? row.external_id : undefined;
    const compensation = {
      minimum: enrichment.salary_min,
      maximum: enrichment.salary_max,
      currency: enrichment.salary_currency,
      period: enrichment.salary_period,
    };
    const facts = posting.shape.facts.unwrap().safeParse({
      ...normalized.facts,
      category: enrichment.category ?? row.category ?? undefined,
      seniority: enrichment.seniority ?? row.experience_level ?? undefined,
      team: row.team || undefined,
      minimumYears: enrichment.experience_years_min ?? undefined,
      compensation: posting.shape.facts.unwrap().shape.compensation.safeParse(compensation).data,
    });
    roles.push({
      ...normalized,
      facts: facts.success ? facts.data : normalized.facts,
      url: item.url && !intermediary(item.url) ? item.url : undefined,
      origin,
      externalId,
      closed: Boolean(row.closed_at),
      employerRef:
        typeof row.company_slug === "string" && row.company_slug
          ? { provider, id: row.company_slug }
          : undefined,
      viaRecruiter: row.via_recruiter === true,
      fingerprint: fingerprint(item.description),
      publishedAt: typeof row.posted_at === "string" ? row.posted_at : undefined,
    });
  }
  return { roles, received: records.length };
}
