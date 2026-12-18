import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  choices,
  employerView,
  employersPath,
  industriesPath,
  type Choice,
  type EmployerView,
  type Sourced,
} from "@job-hunter/contracts";
import { useLoader } from "./useLoader";

const jsonHeaders = { "Content-Type": "application/json" };
const choiceLabels: Record<Choice, string> = {
  neutral: "No preference",
  preferred: "Preferred",
  excluded: "Excluded",
};
const reviewLabels: Record<string, string> = {
  unread: "New",
  reviewed: "Reviewed",
  dismissed: "Dismissed",
  saved: "Saved",
};
const retrieved = new Intl.DateTimeFormat("en-CA", { dateStyle: "medium" });
const firstLetter = 0;

// A cached logo when one exists, otherwise the employer's initial.
export function EmployerMark({ id, name }: { id?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (id && !failed)
    return (
      <img
        className="initial"
        src={employersPath + "/" + id + "/logo"}
        alt=""
        onError={() => setFailed(true)}
      />
    );
  return (
    <span className="initial" aria-hidden="true">
      {name.charAt(firstLetter).toUpperCase()}
    </span>
  );
}

function effectText({ preference, cause }: EmployerView["effective"]) {
  if (preference === "neutral") return "No preference";
  if (cause)
    return (
      choiceLabels[preference] +
      " because you " +
      (preference === "excluded" ? "excluded " : "prefer ") +
      cause
    );
  return choiceLabels[preference] + " · your choice";
}

function Value({ label, item, link }: { label: string; item?: Sourced; link?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {!item ? (
          "Unknown"
        ) : (
          <>
            {link ? (
              <a href={item.value} target="_blank" rel="noreferrer">
                {item.value} ↗
              </a>
            ) : (
              item.value
            )}
            <br />
            <small>
              <a href={item.source} target="_blank" rel="noreferrer">
                {new URL(item.source).hostname}
              </a>
              , retrieved {retrieved.format(new Date(item.retrievedAt))}
            </small>
          </>
        )}
      </dd>
    </div>
  );
}

async function send(path: string, method: string, body: object) {
  const response = await fetch(path, { method, headers: jsonHeaders, body: JSON.stringify(body) });
  if (!response.ok) throw Error((await response.json().catch(() => null))?.error ?? "");
}

export function EmployerPage({ id }: { id: string }) {
  const path = employersPath + "/" + id;
  const key = [path];
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const response = await fetch(path, { signal });
      if (!response.ok) throw Error("Couldn’t load this employer.");
      return employerView.parse(await response.json());
    },
    retry: false,
    networkMode: "always",
  });
  const choose = useMutation({
    mutationFn: ({ target, preference }: { target: string; preference: Choice }) =>
      send(target, "PATCH", { preference }),
    onSettled: () => cache.invalidateQueries({ queryKey: key }),
    networkMode: "always",
    // Save choices in order without disabling the focused control.
    scope: { id: path },
  });
  const refresh = useMutation({
    mutationFn: () => send(path + "/refresh", "POST", {}),
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
    networkMode: "always",
  });
  const name = query.data?.name;
  useEffect(() => {
    if (name) document.title = name + " · Job Hunter";
  }, [name]);
  const loading = useLoader(query.isLoading);
  const refreshing = useLoader(refresh.isPending);
  const saving = useLoader(choose.isPending);
  if (loading) return <p role="status">Loading employer…</p>;
  if (query.isError)
    return (
      <div className="empty">
        <p role="alert">Couldn’t load this employer.</p>
        <button onClick={() => void query.refetch()}>Retry</button>
      </div>
    );
  if (query.isPending) return null;
  const employer = query.data;
  const shown = (target: string, saved: Choice) =>
    choose.isPending && choose.variables.target === target ? choose.variables.preference : saved;
  return (
    <>
      <div className="row employer-title">
        <EmployerMark id={employer.hasLogo ? employer.id : null} name={employer.name} />
        <h1>{employer.name}</h1>
      </div>
      <p className="effect">{effectText(employer.effective)}</p>
      <fieldset>
        <legend>Your preference for {employer.name}</legend>
        {choices.map((choice) => (
          <label key={choice}>
            <input
              type="radio"
              name="preference"
              checked={shown(path, employer.preference) === choice}
              onChange={() => choose.mutate({ target: path, preference: choice })}
            />
            {choiceLabels[choice]}
          </label>
        ))}
      </fieldset>
      <p className="hint">
        Any exclusion wins, then any preference. Preferences stay private and only affect your
        recommendations.
      </p>
      {saving && <p role="status">Saving…</p>}
      {!saving && choose.isError && <p role="alert">Couldn’t save this preference. Try again.</p>}
      <section aria-labelledby="profile-title">
        <h2 id="profile-title">Profile</h2>
        <dl className="profile">
          <Value label="Website" item={employer.profile.website} link />
          <Value label="Overview" item={employer.profile.overview} />
          <Value label="Employer type" item={employer.profile.type} />
        </dl>
        <button disabled={refresh.isPending || refreshing} onClick={() => refresh.mutate()}>
          Refresh profile
        </button>
        <p className="hint">
          Asks an enabled source that knows this employer. Manage sources in Settings.
        </p>
        {refreshing && <p role="status">Refreshing…</p>}
        {!refreshing && refresh.isError && (
          <p role="alert">{refresh.error.message || "Couldn’t refresh this profile. Try again."}</p>
        )}
      </section>
      <section aria-labelledby="industries-title">
        <h2 id="industries-title">Industries</h2>
        {employer.industries.length ? (
          <ul className="plain">
            {employer.industries.map((industry) => (
              <li key={industry.id}>
                <label>
                  Preference for {industry.name}
                  <select
                    value={shown(industriesPath + "/" + industry.id, industry.preference)}
                    onChange={(event) =>
                      choose.mutate({
                        target: industriesPath + "/" + industry.id,
                        preference: event.target.value as Choice,
                      })
                    }
                  >
                    {choices.map((choice) => (
                      <option key={choice} value={choice}>
                        {choiceLabels[choice]}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p>Unknown</p>
        )}
      </section>
      <section aria-labelledby="roles-title">
        <h2 id="roles-title">Roles</h2>
        <ul className="plain">
          {employer.roles.map((role) => (
            <li key={role.id}>
              <strong>{role.title}</strong>
              <br />
              {role.stage ? "Tracked · " + role.stage : reviewLabels[role.review]}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
