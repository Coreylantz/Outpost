import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  job,
  jobInput,
  jobsPath,
  manualEntryCode,
  type Job,
  type JobInput,
} from "@job-hunter/contracts";

const jobsKey = [jobsPath];
const created = 201;
const manualStatus = 422;

async function loadJobs({ signal }: { signal: AbortSignal }) {
  const response = await fetch(jobsPath, { signal });
  if (!response.ok) throw Error("Could not load your jobs.");
  return job.array().parse(await response.json());
}

async function saveJob(input: JobInput) {
  const response = await fetch(jobsPath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await response.json();
  if (response.status === manualStatus && data.code === manualEntryCode) return null;
  if (!response.ok) throw Error("Could not save this job.");
  return { saved: job.parse(data), isNew: response.status === created };
}

function AddJob({ onSave }: { onSave: (message: string) => void }) {
  const cache = useQueryClient();
  const [manual, setManual] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (manual) title.current?.focus();
  }, [manual]);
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
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = jobInput.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
        setInvalid(!parsed.success);
        if (parsed.success)
          save.mutate(parsed.data, {
            onSuccess: (result) => {
              if (result) onSave(result.isNew ? "Job saved." : "Job already saved.");
            },
          });
      }}
    >
      <label>
        Job URL
        <input
          type="url"
          required
          name="url"
          placeholder="https://…"
          onChange={() => {
            setInvalid(false);
            save.reset();
          }}
          readOnly={save.isPending}
        />
      </label>
      {manual && (
        <>
          <p role="status">We couldn't read this posting. Enter the details below.</p>
          <label>
            Title
            <input ref={title} required name="title" />
          </label>
          <label>
            Company
            <input required name="company" />
          </label>
          <label>
            Description
            <textarea required name="description" rows={5} />
          </label>
        </>
      )}
      {invalid && (
        <p role="alert">Use a public http or https link and check that the details are complete.</p>
      )}
      {save.isError && (
        <p role="alert">Unable to save this job. Check your connection and try again.</p>
      )}
      <button className="primary" disabled={save.isPending}>
        {save.isPending ? "Saving…" : "Save job"}
      </button>
    </form>
  );
}

export function App() {
  const [selected, setSelected] = useState<Job | null>();
  const [message, setMessage] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const dialog = useRef<HTMLDialogElement>(null);
  const jobs = useQuery({ queryKey: jobsKey, queryFn: loadJobs, retry: false, enabled: !offline });
  useEffect(() => {
    function update() {
      setOffline(!navigator.onLine);
    }
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  function closeDialog() {
    dialog.current?.close();
    setSelected(undefined);
  }
  function open(item?: Job) {
    setMessage("");
    setSelected(item ?? null);
  }
  useLayoutEffect(() => {
    if (selected !== undefined) {
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
  }, [selected]);
  const [dark, setDark] = useState(
    localStorage.theme === "dark" ||
      (!localStorage.theme && window.matchMedia?.("(prefers-color-scheme: dark)").matches),
  );
  return (
    <div className="workspace" data-theme={dark ? "dark" : "light"}>
      <header>
        <div className="wrap row">
          <strong className="brand">
            <img src="/icon.svg" alt="" width="35" height="35" />
            Job Hunter
          </strong>
          <button
            className="icon"
            aria-label="Dark mode"
            aria-pressed={Boolean(dark)}
            onClick={() => {
              localStorage.theme = dark ? "light" : "dark";
              setDark(!dark);
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z" />
            </svg>
          </button>
        </div>
      </header>
      <main className="wrap">
        <div className="row">
          <h1>Saved jobs</h1>
          <button className="primary" onClick={() => open()} disabled={offline}>
            <span aria-hidden="true">＋</span>Add job
          </button>
        </div>
        <div role="status">{offline ? "You’re offline." : message}</div>
        {offline || jobs.isError ? (
          <div className="empty">
            <p>{offline ? "Reconnect to load your saved jobs." : "Could not load your jobs."}</p>
            <button
              onClick={() => {
                setOffline(!navigator.onLine);
                if (navigator.onLine) void jobs.refetch();
              }}
            >
              Retry
            </button>
          </div>
        ) : jobs.isPending ? (
          <p role="status">Loading jobs…</p>
        ) : !jobs.data.length ? (
          <div className="empty">
            <img alt="" width="240" height="160" src="/folder.svg" />
            <h2>Save your first job</h2>
            <p>
              Add a posting link to keep a copy of the job description, even after the listing
              closes.
            </p>
          </div>
        ) : (
          <ul>
            {jobs.data.map((item) => (
              <li key={item.id}>
                <button className="listing" onClick={() => open(item)}>
                  {item.title}
                </button>
                <span>{item.company}</span>
                <time dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </main>
      {selected !== undefined && (
        <dialog onCancel={closeDialog} ref={dialog} aria-labelledby="heading">
          <div className="row">
            <h2 id="heading">{selected?.title ?? "Add job"}</h2>
            <button className="icon" aria-label="Close" onClick={closeDialog}>
              ×
            </button>
          </div>
          {selected ? (
            <>
              <strong>{selected.company}</strong>
              <p>
                <a href={selected.url} rel="noreferrer" target="_blank">
                  {selected.url}
                </a>
              </p>
              <p className="description">{selected.description}</p>
            </>
          ) : (
            <AddJob
              onSave={(notice) => {
                setMessage(notice);
                closeDialog();
              }}
            />
          )}
        </dialog>
      )}
    </div>
  );
}
