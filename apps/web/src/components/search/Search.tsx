import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  exclusions,
  exclusionsPath,
  opportunitiesPath,
  opportunity,
  preferences,
  maxCriteria,
  maxLabelLength,
  providers,
  runsPath,
  type Criterion,
  type Opportunity,
  type Preferences,
  type Review,
} from "@job-hunter/contracts";
import {
  call,
  entries,
  exclusionsQuery,
  lastSearched,
  matchesQuery,
  preferencesQuery,
  runsQuery,
  scheduleOptions,
  schedules,
  time,
} from "../../api/discovery";
import { jobsKey } from "../../api/jobs";
import { httpStatus, jsonHeaders } from "../../constants/http";
import { useLoader } from "../../hooks/useLoader";
import { useSavePreferences } from "../../hooks/useSavePreferences";
import { ChipInput } from "../common/ChipInput";
import { EmployerMark } from "../common/EmployerMark";
import { PostingSummary } from "../common/PostingSummary";

const listFormat = new Intl.ListFormat("en", { type: "conjunction" });
const availability: Record<Opportunity["availability"], string> = {
  open: "Verified open",
  unknown: "Not verified",
  closed: "Closed",
};
const criteria: Record<Criterion, string> = {
  roles: "role",
  seniority: "seniority",
  locations: "location",
  workModes: "work arrangement",
  minimumAnnualCad: "pay",
};
// Searches record a provider as the source; imports record how I added the role.
const searchedSources = new Set<string>(providers);
// Decision responses omit match reasons, so keep the reasons already shown.
const decisionFields = ["review", "jobId", "availability", "url", "evidence", "checkedAt"] as const;

class SetupError extends Error {}
async function searchNow() {
  const response = await fetch(runsPath, { method: "POST", headers: jsonHeaders, body: "{}" });
  if (response.status === httpStatus.accepted)
    return "A search is already running. New matches appear here when it finishes.";
  if (response.status === httpStatus.conflict) throw new SetupError((await response.json()).error);
  if (response.status === httpStatus.tooManyRequests)
    throw Error("Too many searches. Wait a minute, then try again.");
  if (!response.ok) throw Error("The search failed. Try again later.");
  return "Search finished.";
}

type Notice = { text: string; undo?: () => void; excluded?: boolean };
export function Search() {
  const cache = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState<Notice>({ text: "" });
  const profile = useQuery(preferencesQuery);
  const runs = useQuery(runsQuery);
  const list = useQuery(matchesQuery);
  const queries = [profile, runs, list];
  const loading = useLoader(queries.some((query) => query.isLoading));
  const update = (saved: Opportunity) =>
    cache.setQueryData<Opportunity[]>(matchesQuery.queryKey, (old) =>
      old?.map((item) =>
        item.id === saved.id
          ? { ...item, ...Object.fromEntries(decisionFields.map((key) => [key, saved[key]])) }
          : item,
      ),
    );
  const search = useMutation({
    mutationFn: searchNow,
    networkMode: "always",
    onSuccess: (text) => setNotice({ text }),
    onSettled: () =>
      Promise.all(
        [runsQuery, matchesQuery].map(({ queryKey }) => cache.invalidateQueries({ queryKey })),
      ),
  });
  const searching = useLoader(search.isPending);
  const decide = useMutation({
    networkMode: "always",
    mutationFn: ({ item, review }: { item: Opportunity; review: Review; quiet?: boolean }) =>
      call(opportunitiesPath + "/" + item.id, opportunity, "PATCH", { review }),
    onSuccess: (saved, { item, review, quiet }) => {
      update(saved);
      if (quiet) return;
      if (review === "saved") {
        void cache.invalidateQueries({ queryKey: jobsKey });
        setNotice({ text: "Saved " + item.title + " to your tracker." });
      } else if (review === "dismissed")
        setNotice({
          text: "Dismissed " + item.title + ".",
          undo: () => decide.mutate({ item, review: item.review }),
        });
      else setNotice({ text: "Restored " + item.title + "." });
    },
  });
  const hide = useMutation({
    networkMode: "always",
    mutationFn: (company: string) =>
      call(exclusionsPath, exclusions, "PATCH", { company, excluded: true }),
    onSuccess: (names, company) => {
      cache.setQueryData(exclusionsQuery.queryKey, names);
      // The server knows which employers the exclusion covers.
      void cache.invalidateQueries({ queryKey: matchesQuery.queryKey });
      setNotice({ text: company + " is hidden from new matches.", excluded: true });
      heading.current?.focus();
    },
  });
  const busy = decide.isPending || hide.isPending;
  const [latest] = runs.data ?? [];
  return (
    <>
      <div className="row">
        <h1 ref={heading} tabIndex={-1}>
          Search
        </h1>
        {profile.data && (
          <button
            className="primary"
            disabled={search.isPending || searching}
            onClick={() => {
              setNotice({ text: "" });
              search.mutate();
            }}
          >
            {searching ? "Searching…" : "Search now"}
          </button>
        )}
      </div>
      {profile.data && runs.data && (
        <div className="run-summary">
          <p>
            {lastSearched(runs.data)} {schedules[profile.data.schedule]}
          </p>
          {latest && !searching && (
            <dl className="tally">
              {(
                [
                  ["New", latest.counts.new],
                  ["Already known", latest.counts.known],
                  ["Excluded", latest.counts.excluded],
                  ["Uncertain", latest.counts.unresolved],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      {latest?.status === "failed" && !searching && !search.isError && (
        <p role="alert">The last search failed at {time(latest.finishedAt)}. Try again.</p>
      )}
      {!searching && search.isError && (
        <p role="alert">
          {search.error.message}{" "}
          {search.error instanceof SetupError && (
            <>
              Review <Link to="/settings">Settings</Link>.
            </>
          )}
        </p>
      )}
      <div className="notice">
        <span role="status">
          {notice.text} {notice.excluded && <Link to="/profile">Manage excluded companies</Link>}
        </span>
        {notice.undo && (
          <button
            disabled={busy}
            onClick={() => {
              notice.undo?.();
              setNotice({ text: "" });
            }}
          >
            Undo
          </button>
        )}
      </div>
      {(decide.isError || hide.isError) && (
        <p role="alert">That change wasn’t saved. Check your connection and try again.</p>
      )}
      {loading ? (
        <p role="status">Loading matches…</p>
      ) : queries.some((query) => query.isError) ? (
        <div className="empty">
          <p role="alert">Couldn’t load your matches.</p>
          <button onClick={() => queries.forEach((query) => query.isError && void query.refetch())}>
            Retry
          </button>
        </div>
      ) : queries.some((query) => query.isPending) ? null : !profile.data ? (
        <div className="empty">
          <h2>Tell Job Hunter what you want</h2>
          <p>Add the roles you want to your profile before searching.</p>
          <Link className="button primary" to="/profile">
            Set up your profile
          </Link>
        </div>
      ) : (
        <>
          {list.data!.length ? (
            <ul className="matches">
              {list.data!.map((item) => (
                <Match
                  key={item.id}
                  item={item}
                  busy={busy}
                  decide={(review, quiet) => decide.mutate({ item, review, quiet })}
                  hide={() => hide.mutate(item.company)}
                  verified={update}
                />
              ))}
            </ul>
          ) : (
            <div className="empty">
              <h2>No new matches</h2>
              <p>Roles you’ve already seen stay out of this list.</p>
            </div>
          )}
          <SearchSettings current={profile.data} />
        </>
      )}
    </>
  );
}

type MatchProps = {
  item: Opportunity;
  busy: boolean;
  decide: (review: Review, quiet?: boolean) => void;
  hide: () => void;
  verified: (saved: Opportunity) => void;
};
function Match({ item, busy, decide, hide, verified }: MatchProps) {
  const [open, setOpen] = useState(false);
  const check = useMutation({
    networkMode: "always",
    mutationFn: () => call(opportunitiesPath + "/" + item.id + "/verify", opportunity, "POST", {}),
    onSuccess: verified,
  });
  const checking = useLoader(check.isPending);
  const { facts } = item;
  const added = !item.sources.some((source) => searchedSources.has(source));
  const reasons = item.matchedPreferences.map((key) => criteria[key]);
  const titleId = item.id + "-title";
  const bodyId = item.id + "-details";
  return (
    <li>
      <article className="match" aria-labelledby={titleId}>
        <div className="employer-title row">
          <EmployerMark id={item.employerId} name={item.company} />
          <div>
            <h2 id={titleId}>{item.title}</h2>
            <p>
              {item.company}
              {facts?.location && " · " + facts.location}
              {facts?.workMode && " · " + facts.workMode}
            </p>
          </div>
        </div>
        <ul className="facts" aria-label="Status">
          <li>{availability[item.availability]}</li>
          {item.employerPreference === "preferred" && <li>Preferred employer</li>}
          {added && <li>You added this</li>}
        </ul>
        {Boolean(item.matchedKeywords.length) && (
          <p>Matches your keywords {listFormat.format(item.matchedKeywords)}.</p>
        )}
        {Boolean(reasons.length) && <p>Fits your preferred {listFormat.format(reasons)}.</p>}
        {item.employerId && (
          <p>
            <Link to="/employers/$employerId" params={{ employerId: item.employerId }}>
              About {item.company}
            </Link>
          </p>
        )}
        <div className="row decisions" role="group" aria-label={"Decide on " + item.title}>
          {item.review === "saved" ? (
            <Link to="/tracker">In your tracker</Link>
          ) : item.review === "dismissed" ? (
            <p>Dismissed</p>
          ) : (
            <>
              <button className="primary" disabled={busy} onClick={() => decide("saved")}>
                Save to tracker
              </button>
              <button disabled={busy} onClick={() => decide("dismissed")}>
                Dismiss
              </button>
            </>
          )}
          <button
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => {
              if (!open && item.review === "unread") decide("reviewed", true);
              setOpen(!open);
            }}
          >
            {open ? "Hide details" : "Show details"}
            <span className="visually-hidden"> for {item.title}</span>
          </button>
        </div>
        <div id={bodyId} hidden={!open}>
          <dl className="details">
            <div>
              <dt>Status</dt>
              <dd>{item.evidence ?? availability[item.availability]}</dd>
            </div>
            {item.checkedAt && (
              <div>
                <dt>Last checked</dt>
                <dd>{time(item.checkedAt)}</dd>
              </div>
            )}
            <div>
              <dt>{added ? "Added" : "Found"}</dt>
              <dd>
                {added ? "By you" : "Through " + listFormat.format(item.sources)},{" "}
                {time(item.firstSeen)}
              </dd>
            </div>
          </dl>
          {checking && <p role="status">Checking the employer posting…</p>}
          {!checking && check.isError && (
            <p role="alert">Couldn’t check this posting. Try again later.</p>
          )}
          {!checking && check.isSuccess && item.availability === "unknown" && (
            <p role="status">Still unverified. You can read the summary below.</p>
          )}
          <div className="row">
            {item.url ? (
              <a href={item.url} target="_blank" rel="noreferrer">
                Open employer posting ↗
              </a>
            ) : (
              item.availability !== "closed" && (
                <button disabled={check.isPending || checking} onClick={() => check.mutate()}>
                  Check posting
                </button>
              )
            )}
            {item.review !== "saved" && (
              <button disabled={busy} onClick={hide}>
                Hide {item.company}
              </button>
            )}
          </div>
          <PostingSummary item={item} />
        </div>
      </article>
    </li>
  );
}

const keywordFields = [
  ["keywords", "Nice to have", "Ranks matches higher. Example: React"],
  ["requiredKeywords", "Required", "Every match must mention each one. Example: TypeScript"],
  ["excludedKeywords", "Excluded", "Matches mentioning any of these are left out. Example: Unpaid"],
] as const;
function SearchSettings({ current }: { current: Preferences }) {
  const [invalid, setInvalid] = useState(false);
  const save = useSavePreferences();
  const saving = useLoader(save.isPending);
  return (
    <section className="panel" aria-labelledby="search-settings">
      <h2 id="search-settings">Search settings</h2>
      <form
        onInput={() => save.reset()}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const parsed = preferences.safeParse({
            ...current,
            ...Object.fromEntries(keywordFields.map(([name]) => [name, entries(form, name)])),
            schedule: form.get("schedule"),
          });
          setInvalid(!parsed.success);
          if (parsed.success) save.mutate(parsed.data);
        }}
      >
        <fieldset>
          <legend>Keywords</legend>
          {keywordFields.map(([name, label, example]) => (
            <ChipInput
              key={name}
              name={name}
              label={label}
              list={label + " keywords"}
              help={example + "."}
              initial={current[name]}
            />
          ))}
        </fieldset>
        <fieldset>
          <legend>Automatic search</legend>
          {Object.entries(scheduleOptions).map(([value, label]) => (
            <label className="check" key={value}>
              <input
                type="radio"
                name="schedule"
                value={value}
                defaultChecked={current.schedule === value}
                onChange={() => save.reset()}
              />
              {label}
            </label>
          ))}
          <p className="hint">Times use Toronto time. Search now never changes this schedule.</p>
        </fieldset>
        {invalid && (
          <p role="alert">
            Use up to {maxCriteria} keywords per list, each up to {maxLabelLength} characters.
          </p>
        )}
        {!saving && save.isError && (
          <p role="alert">Couldn’t save your search. Check your connection and try again.</p>
        )}
        <div className="row">
          <button className="primary" disabled={save.isPending || saving}>
            {saving ? "Saving…" : "Save search"}
          </button>
          <span role="status">{!saving && save.isSuccess ? "Search saved." : ""}</span>
        </div>
      </form>
    </section>
  );
}
