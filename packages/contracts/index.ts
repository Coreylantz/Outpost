import { z } from "zod";

export const postingId = z.uuid();
export const jobsPath = "/api/jobs";
export const manualEntryCode = "MANUAL_ENTRY_REQUIRED";
export function normalizeUrl(value: string) {
  const url = new URL(value);
  if (!url.port && /(^|\.)linkedin\.com$/i.test(url.hostname)) {
    const match = url.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(?<id>\d+)\/?$/);
    if (match?.groups?.id) return `https://www.linkedin.com/jobs/view/${match.groups.id}/`;
  }
  for (const key of new Set(url.searchParams.keys())) {
    if (/^(utm_.*|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

// Leave headroom in the PostgreSQL unique index for the encoded URL.
const maxUrlLength = 2048;
const link = z.strictObject({
  url: z
    .httpUrl()
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const { username, password } = new URL(value);
      return !username && !password;
    })
    .transform(normalizeUrl)
    .pipe(z.string().max(maxUrlLength)),
});
// Bound untrusted imports while allowing long role names and multi-page vacancy text.
export const maxLabelLength = 250;
const maxDescriptionLength = 50000;
const label = z.string().trim().nonempty().max(maxLabelLength);
export const maxHighlights = 12;
// Bound untrusted tags to 125,000 characters per role (500 labels at 250 each),
// independent of the much shorter list of highlights displayed in a summary.
export const maxSkills = 500;
const highlights = z.array(label).max(maxHighlights).optional();
export const posting = link.extend({
  facts: z
    .strictObject({
      location: label.optional(),
      workMode: label.optional(),
      employment: label.optional(),
      skills: z.array(label).max(maxSkills).optional(),
      category: label.optional(),
      seniority: label.optional(),
      team: label.optional(),
      minimumYears: z.number().nonnegative().optional(),
      compensation: z
        .strictObject({
          minimum: z.number().nonnegative(),
          maximum: z.number().nonnegative(),
          currency: label,
          period: label,
        })
        .optional(),
      responsibilities: highlights,
      requirements: highlights,
    })
    .optional(),
  source: z.enum(["Direct", "FreeHire", "JSearch", "Paste", "Manual", "Legacy"]).optional(),
  title: label,
  company: label,
  description: z.string().trim().nonempty().max(maxDescriptionLength),
});
export const opportunitiesPath = "/api/opportunities";
export const openLink = (id: string, path = opportunitiesPath) => path + "/" + id + "/open";
export function guardedId(value: string) {
  const idPosition = -2;
  const id = value.split("/").at(idPosition);
  return id &&
    postingId.safeParse(id).success &&
    (value === openLink(id) || value === openLink(id, jobsPath))
    ? id
    : undefined;
}
const guarded = z.string().refine(guardedId);
const displayPosting = posting.extend({ url: z.union([link.shape.url, guarded]) });
export const jobInput = z
  .union([link, displayPosting])
  .refine(({ url }) => !url.startsWith(jobsPath + "/"));
export const stages = [
  "Saved",
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Accepted",
  "Rejected",
  "Withdrawn",
] as const;
const stage = z.enum(stages);
export type Stage = z.infer<typeof stage>;
const resumeVersion = z.string().trim().max(maxLabelLength);
const tracking = z.strictObject({
  stage,
  resumeVersion,
  notes: z.string().max(maxDescriptionLength),
  followUp: z.iso.date().nullable(),
});
export const trackingUpdate = tracking
  .partial()
  .refine((data) => Boolean(Object.keys(data).length));
export type TrackingUpdate = z.infer<typeof trackingUpdate>;
export const stageEvent = z.strictObject({ stage, resumeVersion, at: z.iso.datetime() });
export const job = displayPosting.extend({
  id: postingId,
  createdAt: z.iso.datetime(),
  stage: stage.default("Saved"),
  resumeVersion: resumeVersion.default(""),
  notes: tracking.shape.notes.default(""),
  followUp: tracking.shape.followUp.default(null),
  history: z.array(stageEvent).default([]),
  employerId: postingId.nullable().default(null),
});
export type Job = z.infer<typeof job>;
export type Posting = z.infer<typeof posting>;
export type JobInput = z.infer<typeof jobInput>;

export const integrationsPath = "/api/integrations";
export const discoveryPath = "/api/discover";
export const providers = ["FreeHire", "JSearch"] as const;
export const integration = z.enum(["Direct", ...providers]);
export const integrationUpdate = z.strictObject({ name: integration, enabled: z.boolean() });
const integrationState = z.strictObject({
  enabled: z.boolean(),
  setupComplete: z.boolean(),
});
export const integrations = z.record(integration, integrationState);
export const discoveryQuery = z.strictObject({ query: label });
export const result = displayPosting.extend({ employerId: postingId.nullish() });
export const results = result.array();
export type Result = z.infer<typeof result>;
export type DiscoveryQuery = z.infer<typeof discoveryQuery>;
export type Integrations = z.infer<typeof integrations>;

export const lookupPath = discoveryPath + "/employer";
export const employerQuery = posting
  .pick({ company: true, title: true })
  .extend({ location: label.optional() });
export type EmployerQuery = z.infer<typeof employerQuery>;
export const employerResult = link.nullable();
export function intermediary(url: string) {
  if (guardedId(url)) return false;
  const { hostname, pathname } = new URL(url);
  if (hostname === "google.com" || hostname === "www.google.com")
    return pathname === "/search" || pathname === "/url";
  return /(^|\.)(freehire\.me|whatjobs\.com|linkedin\.com|indeed\.com|indeed\.ca|glassdoor\.com|glassdoor\.ca|ziprecruiter\.com)$/i.test(
    hostname,
  );
}

export const exclusionsPath = discoveryPath + "/exclusions";
export const exclusionUpdate = z.strictObject({ company: label, excluded: z.boolean() });

export const discoveryBase = "/api/discovery";
export const preferencesPath = discoveryBase + "/preferences";
export const runsPath = discoveryBase + "/runs";
export const importsPath = discoveryBase + "/imports";
// Limit each preference list to a short personal shortlist to bound query and matching costs.
export const maxCriteria = 20;
const criteria = z.array(label).max(maxCriteria);
const criteriaFields = z.strictObject({
  roles: criteria,
  seniority: criteria,
  locations: criteria,
  workModes: criteria,
  minimumAnnualCad: z.number().positive(),
});
export const preferences = z.strictObject({
  preferred: criteriaFields.partial().optional(),
  roles: criteria.nonempty(),
  seniority: criteria.default([]),
  locations: criteria.default([]),
  remoteCanada: z.boolean().default(false),
  workModes: criteria.default([]),
  keywords: criteria.default([]),
  requiredKeywords: criteria.default([]),
  excludedKeywords: criteria.default([]),
  minimumAnnualCad: criteriaFields.shape.minimumAnnualCad.optional(),
  schedule: z.enum(["paused", "daily", "twice"]).default("paused"),
});
export type Preferences = z.infer<typeof preferences>;
// Automatic searches run at these hours, Toronto time.
export const morningSearchHour = 8;
export const afternoonSearchHour = 16;
export const reviewStates = ["unread", "reviewed", "dismissed", "saved"] as const;
// "unread" means undecided, so undoing a decision returns the role to new matches.
export const reviewUpdate = z.strictObject({ review: z.enum(reviewStates) });
export type Review = (typeof reviewStates)[number];
export const manualImport = z.union([
  link,
  posting.omit({ source: true }).partial({ url: true }),
  z.strictObject({
    text: z.string().trim().nonempty().max(maxDescriptionLength),
    url: link.shape.url.optional(),
  }),
]);
export const noOverrides = z.strictObject({});
export type Role = Omit<Posting, "url"> & {
  url?: string;
  origin?: string;
  externalId?: string;
  publishedAt?: string;
  fingerprint?: string;
  closed?: boolean;
  employerRef?: EmployerRef;
  // From structured employer data, never the posting URL. Sourced evidence, not ownership.
  employerDomain?: string;
  viaRecruiter?: boolean;
};
export function siteDomain(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return;
  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.port ||
    hiringPlatform(url.href)
  )
    return;
  return url.hostname.toLowerCase().replace(/^www\./, "");
}
// A provider's own ID for the employer. Providers may identify one employer differently.
export type EmployerRef = { provider: (typeof providers)[number]; id: string };
export type RunCounts = Record<
  "fetched" | "new" | "known" | "excluded" | "unresolved" | "closed",
  number
>;

export const employersPath = "/api/employers";
export const industriesPath = "/api/industries";
export const choices = ["neutral", "preferred", "excluded"] as const;
export type Choice = (typeof choices)[number];
export const preferenceUpdate = z.strictObject({ preference: z.enum(choices) });
export const employerPage = "/employers/";
// Any exclusion wins, then any preference. The cause names an inherited industry, or null for my own choice.
export function effectivePreference(
  own: Choice,
  industries: { name: string; preference: Choice }[],
) {
  for (const choice of ["excluded", "preferred"] as const) {
    if (own === choice) return { preference: choice, cause: null };
    const industry = industries.find((item) => item.preference === choice);
    if (industry) return { preference: choice, cause: industry.name };
  }
  return { preference: "neutral" as Choice, cause: null };
}
const choice = z.enum(choices);
const sourced = z.object({ value: z.string(), source: z.httpUrl(), retrievedAt: z.iso.datetime() });
const employerProfile = z
  .object({ website: sourced, overview: sourced, type: sourced, logo: sourced })
  .partial();
export const employerView = z.object({
  id: postingId,
  name: z.string(),
  domain: z.string().nullable(),
  preference: choice,
  profile: employerProfile,
  hasLogo: z.boolean(),
  effective: z.object({ preference: choice, cause: z.string().nullable() }),
  industries: z.array(
    z.object({
      id: postingId,
      name: z.string(),
      preference: choice,
      source: z.string(),
      retrievedAt: z.string(),
    }),
  ),
  roles: z.array(
    z.object({
      id: postingId,
      title: z.string(),
      review: z.string(),
      jobId: postingId.nullable(),
      stage: z.enum(stages).nullable(),
    }),
  ),
});
export type EmployerView = z.infer<typeof employerView>;
export type Sourced = z.infer<typeof sourced>;
export type EmployerProfile = z.infer<typeof employerProfile>;
// Hiring platforms host many employers, so their domains never identify one.
export function hiringPlatform(url: string) {
  return (
    intermediary(url) ||
    /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|icims\.com|smartrecruiters\.com|workable\.com)$/i.test(
      new URL(url).hostname,
    )
  );
}

const instant = z.iso.datetime({ offset: true });
export const criterion = criteriaFields.keyof();
export type Criterion = z.infer<typeof criterion>;
// Unknown keys are stripped so additive API changes never break the interface.
export const opportunity = z.object({
  ...posting.omit({ url: true }).shape,
  id: postingId,
  url: guarded.nullable(),
  review: z.enum(reviewStates),
  availability: z.enum(["unknown", "open", "closed"]),
  evidence: z.string().nullable(),
  checkedAt: instant.nullable(),
  jobId: postingId.nullable(),
  employerId: postingId.nullable(),
  employerPreference: choice,
  sources: z.array(z.string()),
  firstSeen: instant,
  qualifiedAt: instant.nullable(),
  matchedKeywords: z.array(z.string()),
  matchedPreferences: z.array(criterion),
});
export type Opportunity = z.infer<typeof opportunity>;
export const run = z.object({
  id: postingId,
  trigger: z.enum(["scheduled", "manual"]),
  finishedAt: instant,
  status: z.enum(["completed", "failed"]),
  counts: z.record(
    z.enum(["fetched", "new", "known", "excluded", "unresolved", "closed"]),
    z.number(),
  ),
});
export type Run = z.infer<typeof run>;
export const exclusions = z.array(z.string());
