import { lookup } from "node:dns";
import { get as httpGet, type IncomingMessage } from "node:http";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { load } from "cheerio";
import { posting } from "@job-hunter/contracts";

const maxBytes = 2_000_000;
const timeoutMs = 8000;
const ok = 200;

export function isPublicAddress(address: string) {
  return ipaddr.parse(address).range() === "unicast";
}

function request(url: URL) {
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
        signal: AbortSignal.timeout(timeoutMs),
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

export async function importPosting(url: string) {
  const response = await request(new URL(url));
  // Never follow redirects or parse an error page.
  if (response.statusCode !== ok) {
    response.destroy();
    return;
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    if (bytes > maxBytes) return;
    chunks.push(chunk);
  }
  return extractPosting(url, Buffer.concat(chunks).toString());
}

export function extractPosting(url: string, html: string) {
  const $ = load(html);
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
      const description = load(item.description);
      description("script, style").remove();
      description("p, li, br, div").after("\n");
      const parsed = posting.safeParse({
        url,
        title: item.title,
        company: item.hiringOrganization?.name,
        description: description.root().text(),
      });
      if (parsed.success) return parsed.data;
    }
  }
}
