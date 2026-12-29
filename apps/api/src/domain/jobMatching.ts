import { type Role, type Preferences } from "@outpost/contracts";

import { lower } from "./postingNormalization";

type Criteria = NonNullable<Preferences["preferred"]>;

function evidence(role: Role, criteria: Criteria) {
  const { title, facts } = role;
  const { seniority, location, workMode, compensation } = facts ?? {};
  const level = seniority ?? title.match(/\b(junior|senior|staff|principal|intern)\b/i)?.shift();
  const annual =
    compensation?.currency.toUpperCase() === "CAD" &&
    /^(year|yearly|annual)$/i.test(compensation.period);
  return {
    roles: criteria.roles?.some(
      (roleName) =>
        lower(title).includes(lower(roleName)) || lower(facts?.category ?? "") === lower(roleName),
    ),
    seniority: level
      ? criteria.seniority?.some((seniority) => lower(seniority) === lower(level))
      : undefined,
    locations: location
      ? criteria.locations?.some((place) => lower(location).includes(lower(place)))
      : undefined,
    workModes: workMode
      ? criteria.workModes?.some((mode) => lower(mode) === lower(workMode))
      : undefined,
    minimumAnnualCad:
      annual && criteria.minimumAnnualCad
        ? compensation.maximum >= criteria.minimumAnnualCad
        : undefined,
  };
}

function searchable(role: Role) {
  const { facts } = role;
  return lower(
    [
      role.title,
      role.description,
      ...(facts?.skills ?? []),
      ...(facts?.requirements ?? []),
      ...(facts?.responsibilities ?? []),
    ].join(" "),
  );
}

export function matches(role: Role, criteria: Preferences) {
  const { location = "", workMode = "" } = role.facts ?? {};
  const result = evidence(role, criteria);
  if (!result.roles || result.minimumAnnualCad === false) return false;
  if (criteria.seniority.length && result.seniority === false) return false;
  if (criteria.workModes.length && result.workModes === false) return false;
  if (criteria.remoteCanada && /\b(outside|except|excluding)\b[^,;]*\bcanada\b/i.test(location))
    return false;
  const remote =
    criteria.remoteCanada && lower(workMode) === "remote" && /\bcanada\b|^ca$/i.test(location);
  if (criteria.locations.length && result.locations === false && !remote) return false;
  const text = searchable(role);
  if (criteria.excludedKeywords.some((keyword) => text.includes(lower(keyword)))) return false;
  return criteria.requiredKeywords.every((keyword) => text.includes(lower(keyword)));
}

export function preferenceMatches(role: Role, criteria?: Preferences) {
  const text = searchable(role);
  const matchedKeywords =
    criteria?.keywords.filter((keyword) => text.includes(lower(keyword))) ?? [];
  const matchedPreferences = Object.entries(evidence(role, criteria?.preferred ?? {}))
    .filter(([, match]) => match)
    .map(([key]) => key);
  return { matchedKeywords, matchedPreferences };
}
