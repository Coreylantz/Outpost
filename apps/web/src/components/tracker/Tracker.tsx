import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  jobsPath,
  job,
  stages,
  trackingUpdate,
  type Stage,
  type Job,
  type TrackingUpdate,
} from "@job-hunter/contracts";
import { jobsKey } from "../../api/jobs";
import { jsonHeaders } from "../../constants/http";
import { useLoader } from "../../hooks/useLoader";
import { EmployerMark } from "../common/EmployerMark";
import { PostingSummary } from "../common/PostingSummary";
import { Board } from "./Board";
import { useToday } from "./useToday";

const shortDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

type Edit = { item: Job; changes: TrackingUpdate; undo?: boolean };
async function update({ item, changes }: Edit) {
  const response = await fetch(jobsPath + "/" + item.id, {
    method: "PATCH",
    headers: jsonHeaders,
    body: JSON.stringify(changes),
  });
  if (!response.ok) throw Error("Update failed");
  return job.parse(await response.json());
}
const stageOptions = stages.map((stage) => <option key={stage}>{stage}</option>);
const route = getRouteApi("/tracker");
const failure = <p role="alert">Changes weren’t saved. Check your connection and try again.</p>;

export function Tracker({ jobs, clearNotice }: { jobs: Job[]; clearNotice: () => void }) {
  const cache = useQueryClient();
  // The address keeps the search and view across reloads and history. Typing replaces the
  // current entry, so Back leaves the tracker instead of undoing keystrokes.
  const { q, view } = route.useSearch();
  const navigate = route.useNavigate();
  const board = view === "board";
  const search = q ?? "";
  function show(changes: { q?: string; view?: "board" }) {
    void navigate({ search: (current) => ({ ...current, ...changes }), replace: true });
  }
  const [selected, setSelected] = useState("");
  const [editing, setEditing] = useState<Job>();
  const [undo, setUndo] = useState<Edit>();
  const [notice, setNotice] = useState("");
  const pendingFocus = useRef("");
  const today = useToday();
  const due = jobs
    .filter((item) => item.followUp && item.followUp <= today)
    .sort((a, b) => a.followUp!.localeCompare(b.followUp!));
  const visible = jobs.filter((item) =>
    (item.title + " " + item.company).toLowerCase().includes(search.trim().toLowerCase()),
  );
  const change = useMutation({
    mutationFn: update,
    networkMode: "always",
    onSuccess: async (saved, edit) => {
      await cache.cancelQueries({ queryKey: jobsKey });
      cache.setQueryData<Job[]>(jobsKey, (old) =>
        old?.map((item) => (item.id === saved.id ? saved : item)),
      );
      const moved = edit.item.stage !== saved.stage;
      setNotice(moved ? saved.title + " moved to " + saved.stage + "." : "Changes saved.");
      setUndo(
        moved && !edit.undo
          ? { item: saved, changes: { stage: edit.item.stage }, undo: true }
          : undefined,
      );
      setSelected(saved.id);
      if (moved) pendingFocus.current = saved.id;
    },
  });
  useLayoutEffect(() => {
    if (pendingFocus.current && !editing) {
      const button = document.getElementById(pendingFocus.current);
      button?.focus();
      button?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      pendingFocus.current = "";
    }
  });
  function open(item: Job) {
    clearNotice();
    setSelected(item.id);
    setEditing(item);
    change.reset();
  }
  function move(item: Job, stage: Stage) {
    if (item.stage === stage || change.isPending) return;
    clearNotice();
    change.mutate({ item, changes: { stage } });
  }
  function card(item: Job) {
    return (
      <article className="job" data-selected={item.id === selected}>
        <EmployerMark id={item.employerId} name={item.company} />
        <div className="identity">
          <button
            id={item.id}
            className="listing"
            aria-current={item.id === selected}
            onClick={() => open(item)}
          >
            {item.title}
          </button>
          <p>
            {item.employerId ? (
              <Link to="/employers/$employerId" params={{ employerId: item.employerId }}>
                {item.company}
              </Link>
            ) : (
              item.company
            )}
          </p>
        </div>
        <span className="when">
          {item.followUp
            ? "Follow up " + shortDate.format(new Date(item.followUp + "T12:00"))
            : "Saved " + shortDate.format(new Date(item.createdAt))}
        </span>
        <select
          aria-label={"Move " + item.title}
          value={item.stage}
          disabled={change.isPending}
          onChange={(e) => move(item, e.target.value as Stage)}
        >
          {stageOptions}
        </select>
      </article>
    );
  }
  return (
    <>
      {Boolean(due.length) && (
        <section className="due" aria-label="Due follow-ups">
          <h2>
            Due follow-ups <span>{due.length}</span>
          </h2>
          {due.map((item) => (
            <button
              key={item.id}
              aria-label={"Review notes for " + item.title}
              onClick={() => open(item)}
            >
              <strong>{item.title}</strong> · {item.company} ·{" "}
              {item.followUp === today ? "Today" : "Overdue"} ↗
            </button>
          ))}
        </section>
      )}
      <div className="toolbar row">
        <label className="job-search">
          Search jobs
          <input
            type="search"
            value={search}
            onChange={(e) => show({ q: e.target.value || undefined })}
          />
        </label>
        <div className="views" role="group" aria-label="View">
          <button aria-pressed={!board} onClick={() => show({ view: undefined })}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M1 3h2m2 0h10M1 8h2m2 0h10M1 13h2m2 0h10" />
            </svg>
            List
          </button>
          <button aria-pressed={board} onClick={() => show({ view: "board" })}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 2v12M8 2v9M14 2v7" strokeWidth="3" />
            </svg>
            Board
          </button>
        </div>
      </div>
      <div className="notice">
        <span role="status">{notice}</span>
        {undo && (
          <button disabled={change.isPending} onClick={() => change.mutate(undo)}>
            Undo
          </button>
        )}
      </div>
      {change.isError && !editing && failure}
      {board ? (
        <Board jobs={visible} renderCard={card} onMove={move} />
      ) : visible.length ? (
        <ul className="jobs">
          {visible.map((item) => (
            <li key={item.id}>{card(item)}</li>
          ))}
        </ul>
      ) : jobs.length ? (
        <p role="status">No matching jobs.</p>
      ) : (
        <div className="empty">
          <img alt="" width="240" height="160" src="/folder.svg" />
          <h2>Save your first job</h2>
          <p>
            Add a posting link to keep a copy of the job description, even after the listing closes.
          </p>
        </div>
      )}
      {editing && (
        <Details
          item={editing}
          versions={[...new Set(jobs.map((j) => j.resumeVersion).filter(Boolean))]}
          pending={change.isPending}
          failed={change.isError}
          close={() => setEditing(undefined)}
          save={(changes, done) => change.mutate({ item: editing, changes }, { onSuccess: done })}
        />
      )}
    </>
  );
}

type DetailsProps = {
  item: Job;
  versions: string[];
  pending: boolean;
  failed: boolean;
  close: () => void;
  save: (changes: TrackingUpdate, done: () => void) => void;
};
function Details({ item, versions, pending, failed, close, save }: DetailsProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [invalid, setInvalid] = useState(false);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);
  const saving = useLoader(pending);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (saved && !saving) close();
  }, [saved, saving, close]);
  function done() {
    dialog.current?.close();
    close();
  }
  return (
    <dialog ref={dialog} aria-labelledby="job-heading" onCancel={done}>
      <div className="row">
        <h2 id="job-heading">{item.title}</h2>
        <button aria-label="Close" className="icon" onClick={done}>
          ×
        </button>
      </div>
      <p>
        <strong>{item.company}</strong> ·{" "}
        <a href={item.url} target="_blank" rel="noreferrer">
          Original posting ↗
        </a>
      </p>
      <PostingSummary item={item} />
      {item.source && <p className="hint">Source · {item.source}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = Object.fromEntries(new FormData(e.currentTarget));
          const edits = Object.fromEntries(
            Object.entries({ ...fields, followUp: fields.followUp || null }).filter(
              ([key, value]) => item[key as keyof Job] !== value,
            ),
          );
          if (!Object.keys(edits).length) {
            done();
            return;
          }
          const parsed = trackingUpdate.safeParse(edits);
          setInvalid(!parsed.success);
          if (parsed.success) save(parsed.data, () => setSaved(true));
        }}
      >
        <div className="pair">
          <label>
            Stage
            <select name="stage" defaultValue={item.stage}>
              {stageOptions}
            </select>
          </label>
          <label>
            Follow-up date
            <input type="date" name="followUp" defaultValue={item.followUp ?? ""} />
          </label>
        </div>
        <label>
          Resume version
          <input
            name="resumeVersion"
            list="versions"
            aria-describedby="resume-version-help"
            defaultValue={item.resumeVersion}
          />
        </label>
        <p className="hint" id="resume-version-help">
          Example: Frontend v2
        </p>
        <datalist id="versions">
          {versions.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
        <label>
          Notes
          <textarea name="notes" defaultValue={item.notes} rows={3} />
        </label>
        {!saving && failed && failure}
        {invalid && <p role="alert">Check the date or shorten your resume label or notes.</p>}
        <button className="primary" disabled={pending || saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </form>
      <h3>Stage history</h3>
      {item.history.map((event) => (
        <p key={event.at}>
          <strong>{event.stage}</strong> · {new Date(event.at).toLocaleString()}{" "}
          {event.resumeVersion && " · " + event.resumeVersion}
        </p>
      ))}
      <p>Saved · {new Date(item.createdAt).toLocaleString()}</p>
    </dialog>
  );
}
