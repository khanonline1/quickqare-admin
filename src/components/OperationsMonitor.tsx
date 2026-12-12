import React, { useEffect, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { formatDateTime } from "../utils/format";
import { useRead } from "../utils/useRead";
import ReadStatus from "./ReadStatus";

type Queue = {
  key: "assignment" | "complaints" | "refunds"; title: string; description: string;
  checkedAt: string | null; openedAt: string | null; stale: boolean; count: number | null;
  items: { id: string; reference?: string; at?: string }[];
  changes: { at: string; count: number }[];
};
type Monitor = { intervalMinutes: number; queues: Queue[] };
export type OpenIssue = (key: Queue["key"], id: string) => void;

export default function OperationsMonitor({ api, openIssue }: { api: ApiClient; openIssue: OpenIssue }) {
  const [auto, setAuto] = useState(true);
  const read = useRead<Monitor>(api, "/analytics/monitor", "", true);
  const { retry, loading } = read;
  useEffect(() => {
    if (!auto || loading) return;
    const refresh = () => {
      if (!document.hidden) retry();
    };
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [auto, retry, loading]);
  if (!read.data) return <ReadStatus state={read} name="operations monitor" />;
  const { queues, intervalMinutes } = read.data;
  const changes = queues.flatMap(q => q.changes.map(event => ({ ...event, title: q.title })))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20);
  return <div className="insights">
    <section className="section">
      <div className="insight-head">
        <div><h3>Operations monitor</h3>
          <p>Automatic checks every {intervalMinutes} minutes · All times IST</p>
        </div>
        <div className="insight-actions">
          <label><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> Refresh every minute</label>
          <button className="button secondary" onClick={retry} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
        </div>
      </div>
      <div className="insight-grid">
        {queues.map(q => <article key={q.key} className="insight-tile">
          <div className="insight-head"><b>{q.title}</b>
            <span className={"insight-badge " + (q.stale ? "delayed" : q.count ? "attention" : "clear")}>
              {!q.checkedAt ? "Waiting" : q.stale ? "Stale" : q.count ? "Review" : "Clear"}
            </span>
          </div>
          <strong>{q.count === null ? "—" : q.count.toLocaleString("en-IN")}</strong>
          <p>{q.description}</p>
          {q.checkedAt ? <p>Last checked {formatDateTime(q.checkedAt)}</p> : <p>Waiting for the first scan.</p>}
          {q.openedAt && <p>Open since {formatDateTime(q.openedAt)}</p>}
          {q.checkedAt && q.stale && <p role="alert">Check delayed. Showing the last known count.</p>}
          {q.items.length > 0 && <>
            <p>First {q.items.length} by {q.key === "assignment" ? "visit time" : q.key === "refunds" ? "booking date" : "submission time"}</p>
            {q.items.map(item => <button key={item.id} className="insight-record" onClick={() => openIssue(q.key, item.id)}>
              <b>{item.reference || (q.key === "complaints" ? "Complaint " : "Booking ") + item.id.slice(-8)}</b>
              <span>{formatDateTime(item.at)} ›</span>
            </button>)}
          </>}
        </article>)}
      </div>
      <p>Checks flag work for review. Open a record to verify its latest status before taking action.</p>
    </section>
    <section className="section">
      <h3>Recent changes</h3>
      <p>A queue opens when the first item appears and clears when no items remain.</p>
      {changes.length ? changes.map(e => <div key={e.at + e.title} className="insight-event">
        <b>{e.title}</b><span>{e.count ? "Opened with " + e.count : "Cleared"}</span>
        <time dateTime={e.at}>{formatDateTime(e.at)}</time>
      </div>) : <p>No changes recorded yet.</p>}
    </section>
  </div>;
}
