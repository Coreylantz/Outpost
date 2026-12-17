import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  discoveryPath,
  discoveryQuery,
  integrations,
  integrationsPath,
  integration,
  providers,
  results,
  type Posting,
  type Integrations,
} from "@job-hunter/contracts";
import { useState } from "react";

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
  JSearch: "Search aggregated listings through JSearch. Searches may use paid credits.",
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
  if (!response.ok) throw Error("Search unavailable.");
  return results.parse(await response.json());
}
type SearchProps = {
  save: (posting: Posting) => void;
  saving: boolean;
  failed: boolean;
  openSettings: () => void;
};
function Search({
  current,
  save,
  saving,
  failed,
  openSettings,
}: SearchProps & { current: Integrations }) {
  const search = useMutation({ mutationFn: discover, networkMode: "always" });
  const enabled = providers.filter((name) => current[name]);
  const [first] = enabled;
  const [selected, setProvider] = useState(first);
  const provider = selected && current[selected] ? selected : first;
  if (!enabled.length)
    return (
      <>
        <p>Turn on a search provider to discover jobs in Canada.</p>
        <button className="primary" onClick={openSettings}>
          Open integrations
        </button>
      </>
    );
  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          search.mutate(new FormData(event.currentTarget));
        }}
      >
        <label>
          Provider
          <select
            name="provider"
            value={provider}
            onChange={(e) => {
              search.reset();
              setProvider(enabled.find((name) => name === e.target.value));
            }}
          >
            {enabled.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Keywords
          <input
            name="query"
            placeholder="Senior frontend engineer in Toronto"
            required
            onChange={() => search.reset()}
          />
        </label>
        <p className="hint">
          Only your keywords and the Canada filter go to {provider}. Leave out personal information.
        </p>
        <button disabled={search.isPending || saving} className="primary">
          {search.isPending ? "Searching…" : "Search"}
        </button>
      </form>
      {search.isError && (
        <p role="alert">Search failed. Check the provider settings and keywords, then try again.</p>
      )}
      {search.data && (
        <p role="status">
          {search.data.length
            ? "Results from " + provider + " (" + search.data.length + ")"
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

export function Integrations({ configure, ...search }: SearchProps & { configure: boolean }) {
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
  return configure ? (
    <Switches current={query.data} />
  ) : (
    <Search current={query.data} {...search} />
  );
}
