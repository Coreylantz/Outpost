import { jsonHeaders } from "../../constants/http";
import { useLoader } from "../../hooks/useLoader";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  integrations,
  integrationsPath,
  integration,
  type Integrations,
} from "@job-hunter/contracts";

const key = [integrationsPath];
async function settings(init?: RequestInit) {
  const response = await fetch(integrationsPath, init);
  if (!response.ok) throw Error("Settings unavailable.");
  return integrations.parse(await response.json());
}
const explanations = {
  Direct: "Fetch the public page when you save a link. You can always enter details manually.",
  FreeHire: "Find roles for your saved search on employer career pages and hiring platforms.",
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
