import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  afternoonSearchHour,
  exclusions,
  morningSearchHour,
  exclusionsPath,
  opportunitiesPath,
  opportunity,
  preferences,
  preferencesPath,
  run,
  runsPath,
  type Opportunity,
  type Preferences,
  type Run,
} from "@job-hunter/contracts";

export const jsonHeaders = { "Content-Type": "application/json" };
export async function call<T>(
  path: string,
  schema: { parse: (data: unknown) => T },
  method = "GET",
  body?: unknown,
) {
  const init =
    body === undefined ? { method } : { method, headers: jsonHeaders, body: JSON.stringify(body) };
  const response = await fetch(path, init);
  if (!response.ok) throw Error(method + " " + path + " failed with " + response.status);
  return schema.parse(await response.json());
}

export const preferencesQuery = {
  queryKey: [preferencesPath],
  queryFn: () => call(preferencesPath, preferences.nullable()),
};
export const matchesQuery = {
  queryKey: [opportunitiesPath],
  queryFn: () => call(opportunitiesPath, opportunity.array()),
};
export const runsQuery = { queryKey: [runsPath], queryFn: () => call(runsPath, run.array()) };
export const exclusionsQuery = {
  queryKey: [exclusionsPath],
  queryFn: () => call(exclusionsPath, exclusions),
};

export const undecided = (items: Opportunity[]) => items.filter((item) => item.review === "unread");
const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const time = (iso: string) => when.format(new Date(iso));
// Runs arrive newest first.
export function lastSearched(runs: Run[]) {
  const success = runs.find((item) => item.status === "completed");
  return success ? "Last searched " + time(success.finishedAt) + "." : "Not searched yet.";
}
const morning = `${morningSearchHour}:00`;
const both = `${morning} and ${afternoonSearchHour}:00`;
export const schedules: Record<Preferences["schedule"], string> = {
  paused: "Automatic search is paused.",
  daily: `Searches daily at ${morning} Toronto time.`,
  twice: `Searches daily at ${both} Toronto time.`,
};
export const scheduleOptions: Record<Preferences["schedule"], string> = {
  paused: "Paused",
  daily: `Once a day at ${morning}`,
  twice: `Twice a day at ${both}`,
};

// A chip field submits each chip and any text not yet added under one name.
export function entries(form: FormData, name: string) {
  const values = form.getAll(name).map((value) => String(value).trim());
  return values.filter(
    (value, index) =>
      value &&
      values.findIndex((other) => other.toLocaleLowerCase() === value.toLocaleLowerCase()) ===
        index,
  );
}

// Profile and Search both save the one preferences record.
export function useSavePreferences() {
  const cache = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: (value: Preferences) => call(preferencesPath, preferences, "PUT", value),
    onSuccess: (saved) => cache.setQueryData(preferencesQuery.queryKey, saved),
  });
}
