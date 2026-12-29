import {
  type JobInput,
  type TrackingUpdate,
  jobsPath,
  job,
  guardedId,
  openLink,
  opportunitiesPath,
} from "@outpost/contracts";

import { normalize } from "../domain/postingNormalization";
import { importPosting } from "../integrations/postingImporter";
import {
  type Tracked,
  readJobs,
  saveTracking,
  tracked,
  findJob,
  insertJob,
} from "../repositories/jobs.repository";
import { review } from "../repositories/opportunities.repository";
import type { Database } from "../utils/database";
import { enabled } from "./integrations.service";

const present = ({ row, employerId }: Tracked) => ({
  ...normalize({ ...row, url: openLink(row.id, jobsPath) }),
  employerId,
});

export async function listJobs(db: Database) {
  const rows = await readJobs(db);
  return rows.map(present);
}

export async function updateTracking(db: Database, id: string, changes: TrackingUpdate) {
  const updated = await saveTracking(db, id, changes);
  return updated && present(updated);
}

export async function saveJob(db: Database, input: JobInput) {
  const { url } = input;
  if (url.startsWith(opportunitiesPath + "/")) {
    const id = job.shape.id.safeParse(guardedId(url));
    if (!id.success || url !== openLink(id.data)) return "invalid";
    const row = await review(db, id.data, "saved");
    if (!row?.jobId) return "missing";
    return { created: true, job: present(await tracked(db, row.jobId)) };
  }

  const existing = await findJob(db, url);
  if (existing) return { created: false, job: present(existing) };

  const manual = "title" in input ? input : undefined;
  if (manual && (manual.source === "Legacy" || manual.source === "Direct")) return "invalid";
  const imported =
    !manual && (await enabled(db, "Direct"))
      ? await importPosting(url).catch(() => undefined)
      : undefined;
  const snapshot = manual ?? imported;
  if (!snapshot) return "manual";

  const source = manual ? (snapshot.source ?? "Manual") : "Direct";
  const saved = await insertJob(db, { ...snapshot, source }, imported?.employerDomain);
  if (saved) return { created: true, job: present(await tracked(db, saved.id)) };
  const duplicate = await findJob(db, snapshot.url);
  return { created: false, job: duplicate && present(duplicate) };
}
