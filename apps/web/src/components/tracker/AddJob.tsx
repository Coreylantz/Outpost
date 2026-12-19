import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  job,
  jobInput,
  jobsPath,
  manualEntryCode,
  type Job,
  type JobInput,
} from "@job-hunter/contracts";
import { jobsKey } from "../../api/jobs";
import { httpStatus, jsonHeaders } from "../../constants/http";
import { useLoader } from "../../hooks/useLoader";

async function saveJob(input: JobInput) {
  const response = await fetch(jobsPath, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(input),
  });
  const data = await response.json();
  if (response.status === httpStatus.unprocessable && data.code === manualEntryCode) return null;
  if (!response.ok) throw Error("Could not save this job.");
  return { saved: job.parse(data), isNew: response.status === httpStatus.created };
}

export function AddJob({ onSave }: { onSave: (message: string) => void }) {
  const cache = useQueryClient();
  const [manual, setManual] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [draft, setDraft] = useState<{ title: string; company: string; description: string }>();
  const raw = useRef<HTMLTextAreaElement>(null);
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pasting) raw.current?.focus();
    else if (manual) title.current?.focus();
  }, [manual, pasting]);
  const [invalid, setInvalid] = useState(false);
  const save = useMutation({
    mutationFn: saveJob,
    networkMode: "always",
    onSuccess: async (result) => {
      if (!result) {
        setManual(true);
        return;
      }
      await cache.cancelQueries({ queryKey: jobsKey });
      if (!cache.getQueryData(jobsKey)) {
        await cache.invalidateQueries({ queryKey: jobsKey });
        return;
      }
      const { saved } = result;
      cache.setQueryData<Job[]>(jobsKey, (old = []) => [
        saved,
        ...old.filter((item) => item.id !== saved.id),
      ]);
    },
  });
  const saving = useLoader(save.isPending);
  const busy = save.isPending || saving;
  useEffect(() => {
    if (save.data && !saving) onSave(save.data.isNew ? "Job saved." : "Job already saved.");
  }, [save.data, saving, onSave]);
  const submit = save.mutate;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pasting) {
          const [, heading = "", company = "", description = ""] =
            /^([^\n]+)\n*([^\n]*)\n*([\s\S]*)/.exec(raw.current?.value.trim() ?? "") ?? [];
          setDraft({ title: heading.trim(), company: company.trim(), description });
          setPasting(false);
          setManual(true);
          return;
        }
        const parsed = jobInput.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
        setInvalid(!parsed.success);
        if (parsed.success) submit(parsed.data);
      }}
    >
      <label>
        Job URL
        <input
          type="url"
          required={!pasting}
          name="url"
          onChange={() => {
            setInvalid(false);
            save.reset();
          }}
          readOnly={busy}
        />
      </label>
      {!draft && !pasting && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setPasting(true);
            setInvalid(false);
            save.reset();
          }}
        >
          Paste text
        </button>
      )}
      {pasting && (
        <>
          <label>
            Posting text
            <textarea ref={raw} required rows={8} aria-describedby="posting-text-help" />
          </label>
          <p className="hint" id="posting-text-help">
            Put the title and company on separate lines above the description. Review locally before
            saving.
          </p>
          <button type="button" onClick={() => setPasting(false)}>
            Back
          </button>
        </>
      )}
      {manual && (
        <fieldset
          className="manual"
          hidden={pasting}
          disabled={pasting}
          key={draft ? "paste" : "manual"}
        >
          {draft ? (
            <>
              <input type="hidden" name="source" value="Paste" />
              <p role="status">Review the details and add the original URL before saving.</p>
            </>
          ) : (
            <p role="status">Direct import unavailable. Enter the details below.</p>
          )}
          <label>
            Title
            <input ref={title} defaultValue={draft?.title} required name="title" />
          </label>
          <label>
            Company
            <input defaultValue={draft?.company} required name="company" />
          </label>
          <label>
            Description
            <textarea defaultValue={draft?.description} required name="description" rows={5} />
          </label>
        </fieldset>
      )}
      {invalid && (
        <p role="alert">Use a public http or https link and check that the details are complete.</p>
      )}
      {!saving && save.isError && (
        <p role="alert">Unable to save this job. Check your connection and try again.</p>
      )}
      <button className="primary" disabled={busy}>
        {pasting ? "Review details" : saving ? "Saving…" : "Save job"}
      </button>
    </form>
  );
}
