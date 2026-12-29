import { type Choice, type Preferences, openLink } from "@outpost/contracts";

import { matches, preferenceMatches } from "../domain/jobMatching";
import { unknown, inspect } from "../integrations/postingVerifier";
import { profile } from "../repositories/discovery.repository";
import { employerChoices } from "../repositories/employers.repository";
import {
  type Opportunity,
  findOpportunity,
  review,
  listOpportunities,
  saveVerification,
} from "../repositories/opportunities.repository";
import type { Database } from "../utils/database";
import { enabled } from "./integrations.service";

export async function getOpportunity(db: Database, id: string) {
  const row = await findOpportunity(db, id);
  return row && present(row);
}

export async function reviewOpportunity(db: Database, id: string, decision: Opportunity["review"]) {
  const row = await review(db, id, decision);
  return row && present(row);
}

export function present(
  row: Opportunity,
  criteria?: Preferences,
  choices = new Map<string, Choice>(),
) {
  const { fingerprint: _, closed: __, ...role } = row.role;
  return {
    ...role,
    url: row.availability === "open" ? openLink(row.id) : null,
    id: row.id,
    review: row.review,
    jobId: row.jobId,
    employerId: row.employerId,
    employerPreference: (row.employerId && choices.get(row.employerId)) || "neutral",
    sources: row.sources,
    firstSeen: row.firstSeen,
    lastSeen: row.lastSeen,
    qualifiedAt: row.qualifiedAt,
    availability: row.availability,
    checkedAt: row.checkedAt,
    evidence: row.evidence,
    ...preferenceMatches(role, criteria),
  };
}

function score(item: ReturnType<typeof present>) {
  return item.matchedKeywords.length + item.matchedPreferences.length;
}

const preferred = (item: ReturnType<typeof present>) =>
  Number(item.employerPreference === "preferred");

export async function inbox(db: Database, all = false) {
  const criteria = await profile(db);
  const { byId, isExcluded } = await employerChoices(db);
  const rows = await listOpportunities(db, all);
  return (
    rows
      .filter(
        (row) =>
          all ||
          row.sources.some((source) => source !== "FreeHire") ||
          (!isExcluded(row.employerId, row.role.company) &&
            criteria &&
            matches(row.role, criteria) &&
            row.qualifiedAt),
      )
      .map((row) => present(row, criteria ?? undefined, byId))
      // Preferred employers come first among eligible matches.
      .sort((a, b) => preferred(b) - preferred(a) || score(b) - score(a))
  );
}

export async function verifyOpportunity(db: Database, id: string, tracked = false) {
  const row = await findOpportunity(db, id, tracked);
  if (!row) return;
  if (!(await enabled(db, "Direct"))) return;
  const result = await inspect(row.role).catch(() => unknown);
  if (row.availability === "closed" && result.availability === "unknown") return row;
  return saveVerification(db, row, result);
}
