import ipaddr from "ipaddr.js";
import { lookup } from "node:dns";
import { get as httpGet, type IncomingMessage } from "node:http";
import { constants as http } from "node:http2";
import { get as httpsGet } from "node:https";
import { isIP } from "node:net";

import { status } from "./httpStatus";

const maxBytes = 2_000_000;
const timeoutMs = 8000;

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
  while (response.statusCode !== status.ok) {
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
