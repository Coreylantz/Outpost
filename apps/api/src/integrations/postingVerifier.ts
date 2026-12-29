import { type Role, postingId } from "@outpost/contracts";

import { companyName } from "../domain/employerIdentity";
import { status } from "../utils/httpStatus";
import { readPage, isRecord } from "../utils/readPage";

// A live click may need both the board record and its destination. Share one six-second budget.
const timeoutMs = 6000;
export const unknown = {
  availability: "unknown",
  evidence: "Unable to verify this posting",
} as const;
const closed = { availability: "closed", evidence: "Employer reports the vacancy closed" } as const;
const open = { availability: "open", evidence: "Matched current employer listing" } as const;

export async function inspect(role: Role) {
  if (!role.url) return unknown;
  // Strict URL shapes prevent forwarding tracking parameters, redirects or credentials.
  const greenhouse = role.url.match(
    /^https:\/\/job-boards\.greenhouse\.io\/(?<board>[\w-]+)\/jobs\/(?<id>\d+)$/,
  )?.groups;
  const hosted = role.url.match(
    /^https:\/\/(?<host>jobs\.lever\.co|jobs\.ashbyhq\.com)\/(?<board>[\w%-]+)\/(?<id>[a-z0-9-]+)$/i,
  )?.groups;
  const parts = greenhouse ?? hosted;
  if (!parts) return unknown;
  const { board, id } = parts;
  if (!board || !id || (hosted && !postingId.safeParse(id).success)) return unknown;
  const ashby = hosted?.host === "jobs.ashbyhq.com";
  const endpoint = greenhouse
    ? "https://boards-api.greenhouse.io/v1/boards/" + board + "/jobs/" + id
    : ashby
      ? "https://api.ashbyhq.com/posting-api/job-board/" + board
      : "https://api.lever.co/v0/postings/" + board + "/" + id + "?mode=json";
  const options = { redirect: "error", signal: AbortSignal.timeout(timeoutMs) } as const;
  const response = await fetch(endpoint, options);
  if (response.status === status.gone && !ashby) return closed;
  const data = await readPage(response);
  if (!isRecord(data)) return unknown;
  const item =
    ashby && Array.isArray(data.jobs)
      ? data.jobs.find((job) => isRecord(job) && job.id === id && job.isListed === true)
      : data;
  if (!isRecord(item) || String(item.id) !== id) return unknown;
  const title = greenhouse || ashby ? item.title : item.text;
  const url = greenhouse ? item.absolute_url : ashby ? item.jobUrl : item.hostedUrl;
  if (
    typeof title !== "string" ||
    title.trim().toLowerCase() !== role.title.toLowerCase() ||
    typeof url !== "string" ||
    url.toLowerCase() !== role.url.toLowerCase()
  )
    return unknown;
  if (greenhouse) {
    if (
      typeof item.company_name !== "string" ||
      companyName(item.company_name) !== companyName(role.company)
    )
      return unknown;
    if (
      typeof item.application_deadline === "string" &&
      Date.parse(item.application_deadline) < Date.now()
    )
      return closed;
  } else if (
    companyName(decodeURIComponent(board)).replace(/\W/g, "") !==
    companyName(role.company).replace(/\W/g, "")
  )
    return unknown;
  const destination = await fetch(role.url, options);
  await destination.body?.cancel();
  if (destination.status === status.gone) return closed;
  return destination.ok ? open : unknown;
}
