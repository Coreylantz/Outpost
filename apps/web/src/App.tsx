import { useLoader } from "./useLoader";
import { Integrations } from "./Integrations";
import { jobsKey, jobsQuery, Tracker } from "./Tracker";
import { EmployerPage } from "./Employer";
import { Overview } from "./Overview";
import { Search } from "./Search";
import { Profile } from "./Profile";
import { Navigation, navigationId } from "./Navigation";
import { pages, profilePath, searchPath, settingsPath, trackerPath } from "./routes";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  employerPage,
  job,
  jobInput,
  jobsPath,
  manualEntryCode,
  type Job,
  type JobInput,
} from "@job-hunter/contracts";

const systemTheme = window.matchMedia?.("(prefers-color-scheme: dark)");
const created = 201;
const manualStatus = 422;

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

function JobPanel({ onSave }: { onSave: (message: string) => void }) {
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

export function App() {
  const employerId = location.pathname.startsWith(employerPage)
    ? location.pathname.slice(employerPage.length)
    : undefined;
  const page = pages.find(({ path }) => path === location.pathname);
  const isTracker = page?.path === trackerPath;
  useEffect(() => {
    if (!employerId) document.title = (page?.title ?? "Page not found") + " · Job Hunter";
  }, [page, employerId]);
  const dialog = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(false);
  function close() {
    dialog.current?.close();
    setAdding(false);
  }
  const [message, setMessage] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const jobs = useQuery({ ...jobsQuery, retry: false, enabled: !offline && isTracker });
  const loading = useLoader(jobs.isLoading);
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
  useLayoutEffect(() => {
    if (adding) {
      if (!dialog.current?.open) dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
  }, [adding]);
  const [dark, setDark] = useState(() =>
    localStorage.theme ? localStorage.theme === "dark" : Boolean(systemTheme?.matches),
  );
  useEffect(() => {
    function followSystem(event: MediaQueryListEvent) {
      if (!localStorage.theme) setDark(event.matches);
    }
    systemTheme?.addEventListener("change", followSystem);
    return () => systemTheme?.removeEventListener("change", followSystem);
  }, []);

  // index.html applies the same choice before the first paint; this keeps it current.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]');
    const surface = document.querySelector(".workspace");
    if (meta && surface) meta.setAttribute("content", getComputedStyle(surface).backgroundColor);
  }, [dark]);
  return (
    <div className="workspace">
      <a className="skip" href="#main">
        Skip to main content
      </a>
      <header>
        <div className="wrap row">
          <a className="brand" href="/" aria-label="Job Hunter home">
            <img src="/icon.svg" alt="" width="35" height="35" />
            Job Hunter
          </a>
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
              {dark ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 1v4m0 14v4M1 12h4m14 0h4M4 4l3 3m10 10 3 3M4 20l3-3M17 7l3-3" />
                </>
              ) : (
                <path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z" />
              )}
            </svg>
          </button>
          <button className="menu-trigger" popoverTarget={navigationId}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M1 4h16M1 9h16M1 14h16" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            Menu
          </button>
        </div>
      </header>
      <div className="layout">
        <Navigation current={page?.path} />
        {employerId ? (
          <main id="main" tabIndex={-1} className="wrap settings employer">
            <EmployerPage id={employerId} />
          </main>
        ) : !page ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <h1>Page not found</h1>
            <p>
              <a href="/">Go to the overview</a>
            </p>
          </main>
        ) : page.path === searchPath ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <Search />
          </main>
        ) : page.path === profilePath ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <Profile />
          </main>
        ) : page.path === settingsPath ? (
          <main id="main" tabIndex={-1} className="wrap settings">
            <h1>Settings</h1>
            <section aria-labelledby="integration-title">
              <h2 id="integration-title">Integrations</h2>
              <Integrations />
            </section>
          </main>
        ) : !isTracker ? (
          <main id="main" tabIndex={-1} className="wrap">
            <Overview />
          </main>
        ) : (
          <main id="main" tabIndex={-1} className="wrap">
            <div className="row">
              <h1>Job tracker</h1>
              <button
                className="primary"
                onClick={() => {
                  setMessage("");
                  setAdding(true);
                }}
                disabled={offline}
              >
                <span aria-hidden="true">＋</span>Add job
              </button>
            </div>
            <div role="status">{offline ? "You’re offline." : message}</div>
            {loading ? (
              <p role="status">Loading jobs…</p>
            ) : offline || jobs.isError ? (
              <div className="empty">
                <p>
                  {offline ? "Reconnect to load your saved jobs." : "Could not load your jobs."}
                </p>
                <button
                  onClick={() => {
                    setOffline(!navigator.onLine);
                    if (navigator.onLine) void jobs.refetch();
                  }}
                >
                  Retry
                </button>
              </div>
            ) : jobs.isPending ? null : (
              <Tracker jobs={jobs.data} clearNotice={() => setMessage("")} />
            )}
          </main>
        )}
      </div>
      {adding && (
        <dialog onCancel={close} ref={dialog} aria-labelledby="heading">
          <div className="row">
            <h2 id="heading">Add job</h2>
            <button className="icon" aria-label="Close" onClick={close}>
              ×
            </button>
          </div>
          <JobPanel
            onSave={(notice) => {
              setMessage(notice);
              close();
            }}
          />
        </dialog>
      )}
    </div>
  );
}
