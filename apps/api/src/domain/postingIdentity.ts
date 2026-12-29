import { type Role, normalizeUrl } from "@outpost/contracts";

import { companyName } from "./employerIdentity";
import { fingerprint, lower } from "./postingNormalization";

export function identity(role: Role) {
  const keys = [];
  const requisition = role.externalId?.match(/REQ-?\d+/i)?.shift();
  if (requisition && role.fingerprint)
    keys.push(JSON.stringify([companyName(role.company), requisition, role.fingerprint]));
  if (role.origin && role.externalId) keys.push(JSON.stringify([role.origin, role.externalId]));
  if (role.url) {
    const url = new URL(normalizeUrl(role.url));
    if (url.hostname === "boards.greenhouse.io") url.hostname = "job-boards.greenhouse.io";
    if (url.hostname === "job-boards.greenhouse.io") {
      url.search = "";
      url.hash = "";
    }
    keys.push(url.href.replace(/\/$/, ""));
  }
  return keys;
}

export const titleKey = (role: Role) => "title:" + lower(role.title);

export function signature(role: Role) {
  return (
    "content:" +
    JSON.stringify([
      companyName(role.company),
      lower(role.title),
      role.fingerprint ?? fingerprint(role.description),
    ])
  );
}
