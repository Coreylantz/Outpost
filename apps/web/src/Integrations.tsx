import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  discoveryPath,
  discoveryQuery,
  integrations,
  integrationsPath,
  integration,
  results,
  type Posting,
  type Integrations,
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
              aria-disabled={toggle.isPending || locked}
              onClick={() => {
                if (!toggle.isPending) toggle.mutate(name);
              }}
            >
              {current[name] ? "On" : "Off"}
            </button>
          </div>
        );
      })}
      {toggle.isError && <p role="alert">Couldn’t change this setting. Try again.</p>}
      {toggle.isPending && <p role="status">Updating…</p>}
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
  const [first] = search.data ?? [];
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
          with enabled services. Leave out personal information.
        </p>
        <button disabled={search.isPending || saving} className="primary">
          {search.isPending ? "Searching…" : "Search"}
        </button>
      </form>
      {search.data === null && (
        <p role="status">
          Enable a search integration in <a href={settingsPath}>Settings</a> to discover jobs.
        </p>
      )}
      {search.isError && (
        <p role="alert">
          Search failed. Check <a href={settingsPath}>Settings</a> or try again later.
        </p>
      )}
      {search.data && (
        <p role="status">
          {first
            ? `Results from ${first.source} (${search.data.length})`
            : "No matches. Try different keywords."}
        </p>
      )}
      {failed && <p role="alert">Couldn’t save this job. Try again.</p>}
      {search.data?.map((item) => (
        <details key={item.url}>
          <summary>
            <strong>{item.title}</strong>
            <br />
            {item.company}
          </summary>
          <p>
            <a target="_blank" rel="noreferrer" href={item.url}>
              View posting ↗
            </a>
          </p>
          <button className="primary" disabled={saving} onClick={() => save(item)}>
            Save job
          </button>
          <p className="description">{item.description}</p>
        </details>
      ))}
    </>
  );
}

export function Integrations() {
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => settings({ signal }),
    retry: false,
    networkMode: "always",
  });
  if (query.isError)
    return (
      <>
        <p role="alert">Couldn’t load integrations.</p>
        <button onClick={() => void query.refetch()}>Retry</button>
      </>
    );
  if (query.isPending) return <p role="status">Loading integrations…</p>;
  return <Switches current={query.data} />;
}
