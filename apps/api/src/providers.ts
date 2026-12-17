import { posting, type DiscoveryQuery, type providers, type Posting } from "@job-hunter/contracts";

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

function jsearchLink(row: Record<string, unknown>) {
  const options = Array.isArray(row.apply_options) ? row.apply_options.filter(isRecord) : [];
  const [first] = options;
  return (
    options.find((option) => option.is_direct === true)?.apply_link ||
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
      url: free ? row.url || row.apply_url : jsearchLink(row),
    });
    if (result.success && !unique.has(result.data.url)) unique.set(result.data.url, result.data);
  }
  return [...unique.values()];
}
