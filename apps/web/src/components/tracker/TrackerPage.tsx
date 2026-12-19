import { useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { jobsQuery } from "../../api/jobs";
import { useLoader } from "../../hooks/useLoader";
import { AddJob } from "./AddJob";
import { Tracker } from "./Tracker";
import { useOffline } from "./useOffline";

export function TrackerPage() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [adding, setAdding] = useState(false);
  function close() {
    dialog.current?.close();
    setAdding(false);
  }
  const [message, setMessage] = useState("");
  const [offline, recheckOffline] = useOffline();
  const jobs = useQuery({ ...jobsQuery, retry: false, enabled: !offline });
  const loading = useLoader(jobs.isLoading);
  useLayoutEffect(() => {
    if (adding) {
      if (!dialog.current?.open) dialog.current?.showModal();
      dialog.current?.querySelector("input")?.focus();
    }
  }, [adding]);
  return (
    <>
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
          <p>{offline ? "Reconnect to load your saved jobs." : "Could not load your jobs."}</p>
          <button
            onClick={() => {
              recheckOffline();
              if (navigator.onLine) void jobs.refetch();
            }}
          >
            Retry
          </button>
        </div>
      ) : jobs.isPending ? null : (
        <Tracker jobs={jobs.data} clearNotice={() => setMessage("")} />
      )}
      {adding && (
        <dialog onCancel={close} ref={dialog} aria-labelledby="heading">
          <div className="row">
            <h2 id="heading">Add job</h2>
            <button className="icon" aria-label="Close" onClick={close}>
              ×
            </button>
          </div>
          <AddJob
            onSave={(notice) => {
              setMessage(notice);
              close();
            }}
          />
        </dialog>
      )}
    </>
  );
}
