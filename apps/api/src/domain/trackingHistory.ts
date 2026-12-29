import { type Job, type TrackingUpdate } from "@outpost/contracts";

export function trackingHistory(
  current: Pick<Job, "stage" | "resumeVersion" | "history">,
  changes: TrackingUpdate,
) {
  const { stage, resumeVersion = current.resumeVersion } = changes;
  return stage && stage !== current.stage
    ? [{ stage, resumeVersion, at: new Date().toISOString() }, ...current.history]
    : undefined;
}
