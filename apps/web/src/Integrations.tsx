import { PostingSummary } from "./PostingSummary";
import { EmployerMark } from "./Employer";
import { useLoader } from "./useLoader";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  discoveryPath,
  employerPage,
  lookupPath,
  employerResult,
  intermediary,
  discoveryQuery,
  integrations,
  integrationsPath,
  integration,
  results,
  type Posting,
  type Integrations,
  type Result,
} from "@job-hunter/contracts";
export const settingsPath = "/settings";

const key = [integrationsPath];
const jsonHeaders = { "Content-Type": "application/json" };
async function settings(init?: RequestInit) {
  const response = await fetch(integrationsPath, init);
  if (!response.ok) throw Error("Settings unavailable.");
  return integrations.parse(await response.json());
}
const explanations = {
  Direct: "Fetch the public page when you save a link. You can always enter details manually.",
  FreeHire: "Search company career pages through FreeHire.",
  JSearch: "Search when FreeHire is off, unavailable or finds no matches. May use paid credits.",
};
function Switches({ current }: { current: Integrations }) {
  const cache = useQueryClient();
  const toggle = useMutation({
    mutationFn: (name: keyof typeof explanations) =>
      settings({
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name, enabled: !current[name] }),
      }),
    onSuccess: (value) => {
      cache.setQueryData(key, value);
    },
    networkMode: "always",
  });
  const updating = useLoader(toggle.isPending);
  const busy = toggle.isPending || updating;
  return (
    <>
      <p>Changes apply immediately. Turning off a source keeps your saved jobs.</p>
      {integration.options.map((name) => {
        const locked = name === "JSearch" && !current.jsearchConfigured;
        return (
          <div className="setting" key={name}>
            <div>
              <strong>{name}</strong>
              <p id={name}>
                {explanations[name]} {locked && "Set JSEARCH_API_KEY on the server to enable it."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={current[name]}
              aria-label={name}
              aria-describedby={name}
              disabled={locked}
              aria-disabled={busy || locked}
              onClick={() => {
                if (!busy) toggle.mutate(name);
              }}
            >
              {current[name] ? "On" : "Off"}
            </button>
          </div>
        );
      })}
      {!updating && toggle.isError && <p role="alert">Couldn’t change this setting. Try again.</p>}
      {updating && <p role="status">Updating…</p>}
    </>
  );
}
async function discover(form: FormData) {
  const parsed = discoveryQuery.safeParse(Object.fromEntries(form));
  if (!parsed.success) throw Error("Enter a shorter search with at least one word.");
  const response = await fetch(discoveryPath, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(parsed.data),
  });
  const disabled = 403;
  if (response.status === disabled) return null;
  if (!response.ok) throw Error("Search unavailable.");
  return results.parse(await response.json());
}
type SearchProps = {
  save: (posting: Posting) => void;
  saving: boolean;
  failed: boolean;
};
export function Search({ save, saving, failed }: SearchProps) {
  const search = useMutation({ mutationFn: discover, networkMode: "always" });
  const searching = useLoader(search.isPending);
  const matches = searching ? undefined : search.data;
  const [first] = matches ?? [];
  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          search.mutate(new FormData(event.currentTarget));
        }}
      >
        <label>
          Keywords
          <input
            name="query"
            aria-describedby="keywords-help"
            required
            onChange={() => search.reset()}
          />
        </label>
        <p className="hint" id="keywords-help">
          Try “Senior frontend engineer in Toronto”. Search uses your keywords and the Canada filter
          with enabled services. Opening a provider listing can search FreeHire by company and title
          when enabled. Leave out personal information.
        </p>
        <button disabled={search.isPending || searching || saving} className="primary">
          {searching ? "Searching…" : "Search"}
        </button>
      </form>
      {matches === null && (
        <p role="status">
          Enable a search integration in <a href={settingsPath}>Settings</a> to discover jobs.
        </p>
      )}
      {!searching && search.isError && (
        <p role="alert">
          Search failed. Check <a href={settingsPath}>Settings</a> or try again later.
        </p>
      )}
      {matches && (
        <p role="status">
          {first
            ? `Results from ${first.source} (${matches.length})`
            : "No matches. Try different keywords."}
        </p>
      )}
      {failed && <p role="alert">Couldn’t save this job. Try again.</p>}
      {matches?.map((item) => (
        <Match key={item.url} item={item} save={save} saving={saving} />
      ))}
    </>
  );
}

function Match({
  item: { employerId, ...item },
  save,
  saving,
}: Pick<SearchProps, "save" | "saving"> & { item: Result }) {
  const lookup = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const response = await fetch(lookupPath, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          company: item.company,
          title: item.title,
          location: item.facts?.location,
        }),
      });
      if (!response.ok) throw Error("Employer lookup failed");
      return employerResult.parse(await response.json());
    },
  });
  const checking = useLoader(lookup.isPending);
  const url = lookup.data?.url ?? item.url;
  const waiting = checking || lookup.isPending || (intermediary(url) && lookup.isIdle);
  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open && intermediary(item.url) && lookup.isIdle) lookup.mutate();
      }}
    >
      <summary>
        <EmployerMark id={employerId} name={item.company} />
        <strong>{item.title}</strong>
        <br />
        {item.company}
      </summary>
      {employerId && (
        <p>
          <a href={employerPage + employerId}>About {item.company}</a>
        </p>
      )}
      {checking && <p role="status">Looking for employer posting…</p>}
      {!waiting && (
        <p>
          <a target="_blank" rel="noreferrer" href={url}>
            {intermediary(url) ? "View provider listing" : "View posting"} ↗
          </a>
        </p>
      )}
      {!waiting && lookup.isError && <p role="status">Employer lookup unavailable.</p>}
      <button
        className="primary"
        disabled={saving || waiting}
        onClick={() => save({ ...item, url })}
      >
        Save job
      </button>
      <PostingSummary item={item} />
    </details>
  );
}

export function Integrations() {
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => settings({ signal }),
    retry: false,
    networkMode: "always",
  });
  const loading = useLoader(query.isLoading);
  if (loading) return <p role="status">Loading integrations…</p>;
  if (query.isError)
    return (
      <>
        <p role="alert">Couldn’t load integrations.</p>
        <button onClick={() => void query.refetch()}>Retry</button>
      </>
    );
  if (query.isPending) return null;
  return <Switches current={query.data} />;
}
