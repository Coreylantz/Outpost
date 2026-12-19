import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  exclusions,
  exclusionsPath,
  maxCriteria,
  maxLabelLength,
  preferences,
  type Preferences,
} from "@job-hunter/contracts";
import { call, entries, exclusionsQuery, preferencesQuery } from "../../api/discovery";
import { useLoader } from "../../hooks/useLoader";
import { useSavePreferences } from "../../hooks/useSavePreferences";
import { ChipInput } from "../common/ChipInput";

const listCriteria = [
  ["roles", "Roles", "Example: Frontend developer"],
  ["seniority", "Seniority", "Example: Senior"],
  ["locations", "Locations", "Example: Toronto, ON"],
  ["workModes", "Work arrangements", "Example: Hybrid"],
] as const;
const pay = "minimumAnnualCad";
const preferredPrefix = "preferred-";
const amount = (value: FormDataEntryValue | null) => (value ? Number(value) : undefined);

function fromForm(form: FormData, current: Preferences | null) {
  const required = Object.fromEntries(listCriteria.map(([key]) => [key, entries(form, key)]));
  const preferred = Object.fromEntries(
    [
      ...listCriteria.map(([key]) => [key, entries(form, preferredPrefix + key)] as const),
      [pay, amount(form.get(preferredPrefix + pay))] as const,
    ].filter(([, value]) => (Array.isArray(value) ? value.length : value !== undefined)),
  );
  return preferences.safeParse({
    ...current,
    ...required,
    remoteCanada: form.has("remoteCanada"),
    [pay]: amount(form.get(pay)),
    preferred: Object.keys(preferred).length ? preferred : undefined,
  });
}

export function Profile() {
  const profile = useQuery(preferencesQuery);
  const loading = useLoader(profile.isLoading);
  return (
    <>
      <h1>Profile</h1>
      <section className="panel" aria-labelledby="wants">
        <h2 id="wants">What you want</h2>
        {loading ? (
          <p role="status">Loading your profile…</p>
        ) : profile.isError ? (
          <>
            <p role="alert">Couldn’t load your profile.</p>
            <button onClick={() => void profile.refetch()}>Retry</button>
          </>
        ) : profile.isPending ? null : (
          <Wants current={profile.data} />
        )}
      </section>
      <ExcludedCompanies />
    </>
  );
}

function Wants({ current }: { current: Preferences | null }) {
  const [invalid, setInvalid] = useState(false);
  const save = useSavePreferences();
  const saving = useLoader(save.isPending);
  return (
    <form
      onChange={() => save.reset()}
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = fromForm(new FormData(event.currentTarget), current);
        setInvalid(!parsed.success);
        if (parsed.success) save.mutate(parsed.data);
      }}
    >
      <p>
        Required criteria decide which roles become matches. Preferred criteria rank matches higher.
        Roles missing a detail are kept.
      </p>
      {listCriteria.map(([key, legend, example]) => (
        <fieldset key={key}>
          <legend>{legend}</legend>
          <div className="pair">
            <ChipInput
              name={key}
              label="Required"
              list={"Required " + legend.toLocaleLowerCase()}
              help={example + "." + (key === "roles" ? " Add at least one." : "")}
              initial={current?.[key]}
            />
            <ChipInput
              name={preferredPrefix + key}
              label="Preferred"
              list={"Preferred " + legend.toLocaleLowerCase()}
              help={example + "."}
              initial={current?.preferred?.[key]}
            />
          </div>
          {key === "locations" && (
            <label className="check">
              <input type="checkbox" name="remoteCanada" defaultChecked={current?.remoteCanada} />
              Include remote roles anywhere in Canada
            </label>
          )}
        </fieldset>
      ))}
      <fieldset>
        <legend>Pay</legend>
        <div className="pair">
          {(
            [
              ["Required", pay, current?.[pay]],
              ["Preferred", preferredPrefix + pay, current?.preferred?.[pay]],
            ] as const
          ).map(([label, name, value]) => (
            <label key={name}>
              {label}
              <input
                type="number"
                inputMode="numeric"
                min="1"
                name={name}
                defaultValue={value}
                aria-describedby="pay-help"
              />
            </label>
          ))}
        </div>
        <p className="hint" id="pay-help">
          Minimum yearly salary in Canadian dollars. Example: 120000
        </p>
      </fieldset>
      {invalid && (
        <p role="alert">
          Add at least one required role. Use up to {maxCriteria} entries per list, each up to{" "}
          {maxLabelLength} characters.
        </p>
      )}
      {!saving && save.isError && (
        <p role="alert">Couldn’t save your profile. Check your connection and try again.</p>
      )}
      <div className="row">
        <button className="primary" disabled={save.isPending || saving}>
          {saving ? "Saving…" : "Save profile"}
        </button>
        <span role="status">{!saving && save.isSuccess ? "Profile saved." : ""}</span>
      </div>
    </form>
  );
}

function ExcludedCompanies() {
  const cache = useQueryClient();
  const list = useQuery(exclusionsQuery);
  const loading = useLoader(list.isLoading);
  const update = useMutation({
    networkMode: "always",
    mutationFn: (change: { company: string; excluded: boolean }) =>
      call(exclusionsPath, exclusions, "PATCH", change),
    onSuccess: (names) => cache.setQueryData(exclusionsQuery.queryKey, names),
  });
  const busy = update.isPending;
  return (
    <section className="panel" aria-labelledby="excluded-companies">
      <h2 id="excluded-companies">Excluded companies</h2>
      <p>Excluded companies never appear in new matches. Jobs you already track stay.</p>
      {loading ? (
        <p role="status">Loading excluded companies…</p>
      ) : list.isError ? (
        <>
          <p role="alert">Couldn’t load excluded companies.</p>
          <button onClick={() => void list.refetch()}>Retry</button>
        </>
      ) : list.isPending ? null : list.data.length ? (
        <ul className="plain">
          {list.data.map((company) => (
            <li className="row" key={company}>
              {company}
              <button
                aria-label={"Remove " + company}
                disabled={busy}
                onClick={() => update.mutate({ company, excluded: false })}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No excluded companies.</p>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const company = String(new FormData(form).get("company")).trim();
          if (company)
            update.mutate({ company, excluded: true }, { onSuccess: () => form.reset() });
        }}
      >
        <label>
          Company
          <input
            name="company"
            required
            maxLength={maxLabelLength}
            aria-describedby="company-help"
          />
        </label>
        <p className="hint" id="company-help">
          Variations like “Example Studio, Inc.” count as the same company. Employers you exclude on
          their own page appear here too.
        </p>
        {update.isError && (
          <p role="alert">
            Couldn’t update excluded companies. Check your connection and try again.
          </p>
        )}
        <button disabled={busy}>Exclude</button>
      </form>
    </section>
  );
}
