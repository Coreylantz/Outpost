import { type EmployerProfile, type Sourced, hiringPlatform, siteDomain } from "@outpost/contracts";

import { parseAlias } from "../domain/employerIdentity";
import { type EmployerFacts, employerLookups } from "../integrations/freeHire";
import { saveEmployerProfile } from "../repositories/employerProfiles.repository";
import {
  employerProfile,
  findEmployerById,
  listExclusions,
  setExclusion,
} from "../repositories/employers.repository";
import type { Database } from "../utils/database";
import { download } from "../utils/download";
import { enabled } from "./integrations.service";

export {
  employerProfile,
  listExclusions,
  updateIndustryPreference,
  updateEmployerPreference,
} from "../repositories/employers.repository";

export async function updateExclusion(db: Database, company: string, excluded: boolean) {
  await setExclusion(db, company, excluded);
  return listExclusions(db);
}

export async function employerLogo(db: Database, id: string) {
  const row = await findEmployerById(db, id);
  if (!row?.logo || !row.logoType) return;
  return { type: row.logoType, data: Buffer.from(row.logo, "base64") };
}

// Logos are small marks. The live sample was under one kilobyte.
const maxLogoBytes = 100_000;
const logoTypes = /^image\/(webp|png|jpeg|gif)$/;
// The provider sample had a one-line tagline. Reject longer outliers instead of truncating a URL.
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
async function applyFacts(db: Database, id: string, facts: EmployerFacts) {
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
  // A sourced website is evidence of the employer's domain, not proof that it owns it.
  const domain = siteDomain(website);

  await saveEmployerProfile(db, id, {
    profile: found,
    domain,
    logo,
    source,
    industries: facts.industries,
    retrievedAt,
  });
}

export async function refreshEmployer(db: Database, id: string) {
  const row = await findEmployerById(db, id);
  if (!row) return "missing";
  let lookup;
  for (const { provider, id: providerId } of row.identities.map(parseAlias)) {
    const source = employerLookups[provider as keyof typeof employerLookups];
    if (source && (await enabled(db, provider as keyof typeof employerLookups))) {
      lookup = () => source(providerId);
      break;
    }
  }

  if (!lookup) return "disabled";
  try {
    await applyFacts(db, id, await lookup());
  } catch {
    return "failed";
  }

  return employerProfile(db, id);
}
