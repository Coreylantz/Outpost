import { useMutation, useQueryClient } from "@tanstack/react-query";
import { preferences, preferencesPath, type Preferences } from "@job-hunter/contracts";
import { call, preferencesQuery } from "../api/discovery";

// Profile and Search both save the one preferences record.
export function useSavePreferences() {
  const cache = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: (value: Preferences) => call(preferencesPath, preferences, "PUT", value),
    onSuccess: (saved) => cache.setQueryData(preferencesQuery.queryKey, saved),
  });
}
