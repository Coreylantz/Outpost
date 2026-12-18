import { z } from "zod";

export const jobsPath = "/api/jobs";
export const apiPort = 3001;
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
const highlights = z.array(label).max(maxHighlights).optional();
export const posting = link.extend({
  facts: z
    .strictObject({
      location: label.optional(),
      workMode: label.optional(),
      employment: label.optional(),
      skills: highlights,
      responsibilities: highlights,
      requirements: highlights,
    })
    .optional(),
  source: z.enum(["Direct", "FreeHire", "JSearch", "Paste", "Manual", "Legacy"]).optional(),
  title: label,
  company: label,
  description: z.string().trim().nonempty().max(maxDescriptionLength),
});
export const jobInput = z.union([link, posting]);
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
export const job = posting.extend({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  stage: stage.default("Saved"),
  resumeVersion: resumeVersion.default(""),
  notes: tracking.shape.notes.default(""),
  followUp: tracking.shape.followUp.default(null),
  history: z.array(stageEvent).default([]),
});
export type Job = z.infer<typeof job>;
export type Posting = z.infer<typeof posting>;
export type JobInput = z.infer<typeof jobInput>;

export const integrationsPath = "/api/integrations";
export const discoveryPath = "/api/discover";
export const providers = ["FreeHire", "JSearch"] as const;
export const integration = z.enum(["Direct", ...providers]);
export const integrationUpdate = z.strictObject({ name: integration, enabled: z.boolean() });
export const integrations = z.strictObject({
  Direct: z.boolean(),
  FreeHire: z.boolean(),
  JSearch: z.boolean(),
  jsearchConfigured: z.boolean(),
});
export const discoveryQuery = z.strictObject({ query: label });
export const results = posting.array();
export type DiscoveryQuery = z.infer<typeof discoveryQuery>;
export type Integrations = z.infer<typeof integrations>;

export const lookupPath = discoveryPath + "/employer";
export const employerQuery = posting
  .pick({ company: true, title: true })
  .extend({ location: label.optional() });
export type EmployerQuery = z.infer<typeof employerQuery>;
export const employerResult = link.nullable();
export function intermediary(url: string) {
  const { hostname, pathname } = new URL(url);
  if (hostname === "google.com" || hostname === "www.google.com")
    return pathname === "/search" || pathname === "/url";
  return /(^|\.)(freehire\.me|whatjobs\.com|linkedin\.com|indeed\.com|indeed\.ca|glassdoor\.com|glassdoor\.ca|ziprecruiter\.com)$/i.test(
    hostname,
  );
}

export const exclusionsPath = discoveryPath + "/exclusions";
export const exclusionUpdate = z.strictObject({ company: label, excluded: z.boolean() });
