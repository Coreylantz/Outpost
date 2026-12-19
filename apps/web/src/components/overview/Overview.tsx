import type { ReactNode } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { stages } from "@job-hunter/contracts";
import {
  lastSearched,
  matchesQuery,
  preferencesQuery,
  runsQuery,
  schedules,
  time,
  undecided,
} from "../../api/discovery";
import { jobsQuery } from "../../api/jobs";
import { useLoader } from "../../hooks/useLoader";
import { profilePath, searchPath, trackerPath } from "../../routes";

function Card({
  title,
  queries,
  children,
}: {
  title: string;
  queries: UseQueryResult[];
  children: () => ReactNode;
}) {
  const id = title.toLowerCase().replaceAll(" ", "-") + "-summary";
  const loading = useLoader(queries.some((query) => query.isLoading));
  const failed = queries.filter((query) => query.isError);
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {loading ? (
        <p role="status">Loading…</p>
      ) : failed.length ? (
        <>
          <p role="alert">Couldn’t load this summary.</p>
          <button onClick={() => failed.forEach((query) => void query.refetch())}>Retry</button>
        </>
      ) : queries.some((query) => query.isPending) ? null : (
        children()
      )}
    </section>
  );
}

export function Overview() {
  const profile = useQuery(preferencesQuery);
  const matches = useQuery(matchesQuery);
  const runs = useQuery(runsQuery);
  const jobs = useQuery(jobsQuery);
  return (
    <>
      <h1>Overview</h1>
      <div className="cards">
        <Card title="New matches" queries={[profile, matches]}>
          {() =>
            profile.data ? (
              <>
                <p className="figure">
                  <strong>{undecided(matches.data!).length}</strong> waiting for your decision
                </p>
                <a href={searchPath}>Review new matches</a>
              </>
            ) : (
              <>
                <p>Tell Job Hunter which roles you want so it can find matches.</p>
                <a href={profilePath}>Set up your profile</a>
              </>
            )
          }
        </Card>
        <Card title="Applications" queries={[jobs]}>
          {() => (
            <>
              <dl className="tally">
                {stages.map((stage) => {
                  const count = jobs.data!.filter((item) => item.stage === stage).length;
                  return (
                    Boolean(count) && (
                      <div key={stage}>
                        <dt>{stage}</dt>
                        <dd>{count}</dd>
                      </div>
                    )
                  );
                })}
              </dl>
              {!jobs.data!.length && <p>No tracked jobs yet.</p>}
              <a href={trackerPath}>Open job tracker</a>
            </>
          )}
        </Card>
        <Card title="Search" queries={[profile, runs]}>
          {() => {
            const [latest] = runs.data!;
            return (
              <>
                {latest?.status === "failed" && (
                  <p role="alert">The last search failed at {time(latest.finishedAt)}.</p>
                )}
                <p>{lastSearched(runs.data!)}</p>
                {profile.data && <p>{schedules[profile.data.schedule]}</p>}
                <a href={searchPath}>Change search</a>
              </>
            );
          }}
        </Card>
      </div>
    </>
  );
}
