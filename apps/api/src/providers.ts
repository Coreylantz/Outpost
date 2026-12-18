import { isEmployerBoard } from "./employer";
import { normalize } from "./normalize";
import {
  intermediary,
  posting,
  type DiscoveryQuery,
  type providers,
  type Posting,
} from "@job-hunter/contracts";

// Bound one interactive search to a single page, including decoded response bytes.
const pageSize = 20;
const maxBytes = 2_000_000;
const timeoutMs = 10_000;
const unavailable = "Search unavailable";

async function readPage(response: Response) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new Error(unavailable);
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxBytes) throw new Error(unavailable);
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString()) as { data?: unknown };
}

function isRecord(value: unknown): value is Record<string, unknown> {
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
  if (typeof row.url === "string" && row.url) return employerPages.get(row.url) ?? row.url;
  if (/^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/[\w-]+:\/job\/[\w%/-]+$/i.test(external)) {
    const workday = "https://" + external.replace(":", "");
    return employerPages.get(workday) ?? workday;
  }
  return row.apply_url;
}

function jsearchLink(row: Record<string, unknown>) {
  const options = Array.isArray(row.apply_options) ? row.apply_options.filter(isRecord) : [];
  const [first] = options;
  const links = options.filter(
    ({ apply_link }) =>
      typeof apply_link === "string" &&
      posting.shape.url.safeParse(apply_link).success &&
      !intermediary(apply_link),
  );
  return (
    links.find((option) => option.is_direct === true)?.apply_link ||
    links.find((option) => isEmployerBoard(String(option.apply_link)))?.apply_link ||
    row.job_apply_link ||
    first?.apply_link ||
    row.job_google_link
  );
}

type ProviderSearch = DiscoveryQuery & { provider: (typeof providers)[number] };
export async function searchProvider({ provider, query }: ProviderSearch): Promise<Posting[]> {
  const free = provider === "FreeHire";
  const url = new URL(
    free
      ? "https://freehire.me/api/v1/agent/jobs/search"
      : "https://api.openwebninja.com/jsearch/search-v2",
  );
  const headers: Record<string, string> = { accept: "application/json" };
  if (free) {
    url.search = new URLSearchParams({
      q: query,
      countries: "CA",
      description_format: "text",
      limit: String(pageSize),
    }).toString();
  } else {
    const key = process.env.JSEARCH_API_KEY?.trim();
    if (!key) throw new Error(unavailable);
    headers["x-api-key"] = key;
    url.search = new URLSearchParams({ query, country: "ca" }).toString();
  }
  const response = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const { data } = await readPage(response);
  const rows = !free && isRecord(data) ? data.jobs : data;
  if (!Array.isArray(rows)) throw new Error(unavailable);
  const unique = new Map<string, Posting>();
  for (const row of rows) {
    if (unique.size >= pageSize) break;
    if (!isRecord(row) || row.closed_at) continue;
    const result = posting.safeParse({
      source: provider,
      title: free ? row.title : row.job_title,
      company: free ? row.company : row.employer_name,
      description: free ? row.description : row.job_description,
      url: free ? freeHireLink(row) : jsearchLink(row),
    });
    if (!result.success || unique.has(result.data.url)) continue;
    const enrichment = isRecord(row.enrichment) ? row.enrichment : {};
    const highlights = isRecord(row.job_highlights) ? row.job_highlights : {};
    const requirements = Array.isArray(enrichment.requirements)
      ? enrichment.requirements.filter(isRecord).map((item) => item.text)
      : undefined;
    unique.set(
      result.data.url,
      normalize(
        result.data,
        free
          ? {
              location: row.location,
              workMode: row.work_mode,
              skills: row.skills,
              requirements,
            }
          : {
              location: row.job_city || row.job_country,
              workMode: row.job_is_remote === true ? "Remote" : undefined,
              employment: row.job_employment_type,
              requirements: highlights.Qualifications,
              responsibilities: highlights.Responsibilities,
            },
      ),
    );
  }
  return [...unique.values()];
}
