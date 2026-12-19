import { job, jobsPath } from "@job-hunter/contracts";

export const jobsKey = [jobsPath];
export const jobsQuery = {
  queryKey: jobsKey,
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const response = await fetch(jobsPath, { signal });
    if (!response.ok) throw Error("Could not load your jobs.");
    return job.array().parse(await response.json());
  },
};
