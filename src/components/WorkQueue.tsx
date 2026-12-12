import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Pagination from "./Pagination";
import ReadStatus from "./ReadStatus";
import type { ApiMeta } from "../types/admin";

export const QueueOwner = React.createContext("");
type Filters = { q: string; status: string; sort: string; page: number; extra: string };
const empty = { q: "", status: "", sort: "", page: 1, extra: "" };

// History is scoped to the current page and signed-in operator. A search may
// contain a phone number, so never put it into the URL or shared storage.
export function useQueue(name: string, initialStatus = "") {
  const owner = useContext(QueueOwner);
  const key = owner + "/" + name;
  const initial = { ...empty, status: initialStatus };
  const read = useCallback(() => window.history?.state?.queue === key ? window.history.state : null, [key]);
  const [filters, set] = useState<Filters>(() => read()?.filters ?? initial);
  const [term, setTerm] = useState(filters.q);
  const [id, select] = useState<string | null>(() => read()?.record ?? null);
  const [period, setPeriod] = useState<string>(() => read()?.period ?? "");
  const [sequence, bump] = useState(0);
  useLayoutEffect(() => {
    const history = window.history;
    if (!history || !owner) return;
    history.replaceState({ ...history.state, queue: key, filters, period, record: id }, "");
  }, [key, owner, filters, id, period]);
  useEffect(() => {
    if (!owner) return;
    const restore = () => {
      const state = read();
      if (!state) return;
      if (id && !state.record && !window.dispatchEvent(new Event("qq:leaving-record", { cancelable: true }))) {
        window.history.pushState({ ...state, record: id }, "");
        return;
      }
      set(state.filters);
      setTerm(state.filters.q);
      select(state.record);
      setPeriod(state.period);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [read, owner, id]);
  const open = useCallback((record: string) => {
    const history = window.history;
    if (owner && history && !history.state?.record) {
      history.pushState({ ...history.state, record }, "");
    }
    bump(n => n + 1);
    select(record);
  }, [owner]);
  const close = () => {
    if (owner && read()?.record) window.history.back();
    else select(null);
  };
  const update = useCallback((patch: Partial<Filters>) => set(old => ({ ...old, page: 1, ...patch })), []);
  const clear = () => { setTerm(""); set(empty); setPeriod(""); };
  const params = new URLSearchParams({ page: String(filters.page) });
  if (filters.status) params.set("status", filters.status);
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.q) params.set("q", filters.q);
  return { filters, term, setTerm, params, update, clear, id, sequence, open, close, period, setPeriod };
}

export const label = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
export function Status({ value }: { value: string }) {
  const tone = ["ACTIVE","COMPLETED","APPROVED","RESOLVED","PAID","ONLINE"].includes(value) ? "good"
    : ["FAILED","BLOCKED","REJECTED","NO_PARTNER_AVAILABLE","CANCELLED"].includes(value) ? "bad"
    : ["PENDING","SUBMITTED","SEARCHING","PENDING_PAYMENT","NEEDS_RESCHEDULING"].includes(value) ? "wait" : "plain";
  return <span className={"work-status " + tone}>{label(value || "Unknown")}</span>;
}

type Queue = ReturnType<typeof useQueue>;
export function FiltersBar({ queue, placeholder, statuses, extra, retry, children }: {
  queue: Queue; placeholder: string; statuses: string[]; extra?: [string, string[]];
  retry: () => void; children?: React.ReactNode;
}) {
  const { filters, term, setTerm, update } = queue;
  return <div className="work-filters">
    {children}
    <form onSubmit={e => {
      e.preventDefault();
      if (filters.q === term.trim() && filters.page === 1) retry();
      update({ q: term.trim() });
    }}>
      <label className="work-search">Search
        <input type="search" className="input" value={term} placeholder={placeholder}
          onChange={e => setTerm(e.target.value)} />
      </label>
      <label>Status<select className="input" value={filters.status} onChange={e => update({status:e.target.value})}>
        <option value="">All statuses</option>
        {statuses.map(s => <option key={s} value={s}>{label(s)}</option>)}
      </select></label>
      {extra && <label>{extra[0]}<select className="input" value={filters.extra} onChange={e => update({extra:e.target.value})}>
        <option value="">All</option>
        {extra[1].map(s => <option key={s} value={s}>{label(s)}</option>)}
      </select></label>}
      <label>Order<select className="input" value={filters.sort} onChange={e => update({sort:e.target.value})}>
        <option value="">Newest first</option><option value="oldest">Oldest first</option>
      </select></label>
      <div className="row"><button className="button">Search</button>
        <button type="button" className="button secondary" onClick={queue.clear}>Clear</button></div>
    </form>
    {filters.q && <div className="work-query">Showing matches for <strong>{filters.q}</strong></div>}
  </div>;
}

export function WorkList({ title, queue, read, count, meta = read.meta, columns, children }: {
  title: string; queue: Queue; count: number; meta?: ApiMeta; columns: string[];
  read: { loading: boolean; error: string; retry: () => void; meta: ApiMeta };
  children: React.ReactNode;
}) {
  const { page } = queue.filters;
  const { update } = queue;
  const total = meta.pagination?.total ?? count;
  const size = meta.pagination?.pageSize || 20;
  useEffect(() => {
    const last = Math.max(1, Math.ceil(total / size));
    if (!read.loading && !read.error && page > last) update({ page: last });
  }, [read.loading, read.error, page, total, size, update]);
  return <section className="section work-list">
    <div className="work-title"><h3>{title} {!read.loading && !read.error && <span>{total}</span>}</h3>
      <button className="button secondary sm" disabled={read.loading} onClick={read.retry}>Refresh</button>
    </div>
    <ReadStatus state={read} name={title.toLowerCase()} />
    {!read.loading && !read.error && (count ? <>
      <div className="work-scroll" role="region" aria-label={title} tabIndex={0}>
        <table className="table" role="table"><thead role="rowgroup"><tr role="row">{columns.map(c => <th key={c} role="columnheader" scope="col">{c}</th>)}</tr></thead>
          <tbody role="rowgroup">{children}</tbody></table>
      </div>
      <Pagination meta={meta} onPage={page => queue.update({page})}/>
    </> : <div className="empty-state">No matching records. <button className="button secondary" onClick={queue.clear}>Clear filters</button></div>)}
  </section>;
}

// Drawer edits live only in React. Guard both a browser Back action and a
// reload. An auxiliary dialog can close while leaving its draft in the drawer.
export function useDraftGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty || !window.history?.state?.record) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    const check = (event: Event) => {
      if (!window.confirm("Discard unsaved changes to this record?")) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("qq:leaving-record", check);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("qq:leaving-record", check);
    };
  }, [dirty]);
}

export function Panel({ title, close, children, compact = false }: {
  title: string; close: () => void; children: React.ReactNode; compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} aria-label={title} className={"work-panel" + (compact ? " work-modal" : "")}
    onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="work-frame">
      <header><h2>{title}</h2><button className="button secondary" onClick={close} aria-label={"Close " + title}>Close</button></header>
      <div className="work-body">{children}</div>
    </div>
  </dialog>;
}
