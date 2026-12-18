import { normalize } from "./normalize";
import { constants as http } from "node:http2";
import { lookup } from "node:dns";
import { get as httpGet, type IncomingMessage } from "node:http";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";
import { posting, siteDomain, type Posting, type Role } from "@job-hunter/contracts";

const maxBytes = 2_000_000;
const timeoutMs = 8000;
const ok = 200;

export function isPublicAddress(address: string) {
  return ipaddr.parse(address).range() === "unicast";
}

function request(url: URL, signal: AbortSignal) {
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw Error("Unsupported URL");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.port || (isIP(host) && !isPublicAddress(host))) {
    throw new Error("Unsupported destination");
  }
  const get = url.protocol === "https:" ? httpsGet : httpGet;
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(
      url,
      {
        agent: false,
        signal,
        // Use the checked address for this socket, without a second DNS lookup.
        lookup(hostname, options, callback) {
          lookup(hostname, (error, address, family) => {
            if (error || !isPublicAddress(address)) {
              callback(error ?? new Error("Unsupported address"), "", family);
              return;
            }
            if (options.all) callback(null, [{ address, family }]);
            else callback(null, address, family);
          });
        },
      },
      resolve,
    ).on("error", reject);
  });
}

const redirects = new Set<number>([
  http.HTTP_STATUS_MOVED_PERMANENTLY,
  http.HTTP_STATUS_FOUND,
  http.HTTP_STATUS_SEE_OTHER,
  http.HTTP_STATUS_TEMPORARY_REDIRECT,
  http.HTTP_STATUS_PERMANENT_REDIRECT,
]);
const maxRedirects = 3;
// Fetch a public resource of an accepted type within the size limit, following safe redirects.
export async function download(url: string, accepts: RegExp, limit = maxBytes) {
  const signal = AbortSignal.timeout(timeoutMs);
  let current = new URL(url);
  let response = await request(current, signal);
  let followed = 0;
  while (response.statusCode !== ok) {
    response.destroy();
    const location = response.headers.location;
    if (
      !location ||
      !response.statusCode ||
      !redirects.has(response.statusCode) ||
      followed >= maxRedirects
    )
      return;
    const next = new URL(location, current);
    if (current.protocol === "https:" && next.protocol !== "https:") return;
    current = next;
    followed++;
    response = await request(current, signal);
  }
  const type = response.headers?.["content-type"]?.split(";").shift()?.trim();
  if (type && !accepts.test(type)) {
    response.destroy();
    return;
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > limit) return;
    chunks.push(chunk);
  }
  return { url: current.href, type, body: Buffer.concat(chunks) };
}

export async function importPosting(url: string) {
  const page = await download(url, /^(text\/html|application\/xhtml\+xml)$/i);
  if (page) return extractPosting(page.url, page.body.toString());
}

export function extractPosting(
  url: string,
  html: string,
): (Posting & Pick<Role, "employerDomain">) | undefined {
  const $ = load(html);
  const canonical = $('link[rel="canonical"]').attr("href");
  if (canonical && URL.canParse(canonical, url)) {
    const target = new URL(canonical, url);
    if (
      target.origin === new URL(url).origin &&
      target.pathname !== "/" &&
      !target.username &&
      !target.password
    )
      url = target.href;
  }
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    let data;
    try {
      data = JSON.parse($(script).text());
    } catch {
      continue;
    }
    for (const item of [data].flat().flatMap((entry) => entry?.["@graph"] ?? entry)) {
      if (![item?.["@type"]].flat().includes("JobPosting") || typeof item.description !== "string")
        continue;
      const [location] = [item.jobLocation].flat();
      const address = location?.address;
      const [employment] = [item.employmentType].flat();
      const parsed = posting.safeParse({
        url,
        title: item.title,
        company: item.hiringOrganization?.name,
        description: item.description,
      });
      const organization = item.hiringOrganization ?? {};
      const employerDomain = [organization.sameAs, organization.url]
        .flat()
        .map(siteDomain)
        .find(Boolean);
      if (parsed.success)
        return {
          ...normalize(parsed.data, {
            location:
              [address?.addressLocality, address?.addressRegion].filter(Boolean).join(", ") ||
              address?.addressCountry,
            workMode: item.jobLocationType === "TELECOMMUTE" ? "Remote" : undefined,
            employment,
            skills: item.skills,
          }),
          ...(employerDomain ? { employerDomain } : {}),
        };
    }
  }

  // Restrict the fallback to a single explicitly marked job, avoiding search and login pages.
  $("script,style,nav,noscript,header,footer,form,aside,template,iframe,button").remove();
  const onePosting = 1;
  const title = $("h1");
  const description = $(
    '.job-description, #job-description, [itemtype$="/JobPosting"] [itemprop="description"]',
  );
  if (title.length !== onePosting || description.length !== onePosting) return;
  description.find("p,li,br,div").after("\n");
  const parsed = posting.safeParse({
    url,
    title: title.text(),
    company:
      $('[itemprop="hiringOrganization"] [itemprop="name"],.company-name').first().text() ||
      $('meta[property="og:site_name"]').attr("content"),
    description: description.text(),
  });
  if (parsed.success) return normalize(parsed.data);
}
