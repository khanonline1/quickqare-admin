import React, { useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { currency, formatDate } from "../utils/format";
import { useRead } from "../utils/useRead";
import ReadStatus from "../components/ReadStatus";
import CustomerCredits from "../components/CustomerCredits";
import { FiltersBar, Panel, Status, useQueue, WorkList } from "../components/WorkQueue";

type Customer = {
  id: string; name: string; phone: string; email?: string; status: string; createdAt: string; isDeleted?: boolean;
};
type Visit = {
  _id: string; bookingNumber?: string; scheduledDate: string; services?: { name: string }[];
  totalAmount: number; status: string;
};

export default function CustomersPage({ api, canManageCredits }: { api: ApiClient; canManageCredits: boolean }) {
  const queue = useQueue("customers");
  const list = useRead<(Customer & { totalBookings: number; totalSpent: number })[]>(api, "/customers?" + queue.params);
  return <>
    <FiltersBar queue={queue} placeholder="Name, phone or email" statuses={["ACTIVE", "BLOCKED"]} retry={list.retry} />
    <WorkList title="Customers" queue={queue} read={list} count={list.data?.length ?? 0}
      columns={["Customer", "Email", "Joined", "Paid bookings", "Gross spend", "Status", "Actions"]}>
      {list.data?.map(row => <tr key={row.id}>
        <td data-label="Customer"><strong>{row.name || "Guest"}</strong><small>{row.phone}</small></td>
        <td data-label="Email">{row.email || "—"}</td><td data-label="Joined">{formatDate(row.createdAt)}</td>
        <td data-label="Paid bookings">{row.totalBookings}</td><td data-label="Gross spend">{currency.format(row.totalSpent)}</td>
        <td data-label="Status"><Status value={row.isDeleted ? "DELETED" : row.status}/></td>
        <td data-label="Actions"><button className="button secondary" aria-label={"View customer " + (row.name || row.phone)}
          onClick={() => queue.open(row.id)}>View</button></td>
      </tr>)}
    </WorkList>
    {queue.id && <Panel title="Customer details" close={queue.close}>
      <CustomerDetail key={queue.id} id={queue.id} api={api} credits={canManageCredits} refresh={list.retry}/>
    </Panel>}
  </>;
}

function CustomerDetail({ api, id, credits, refresh }: { api: ApiClient; id: string; credits: boolean; refresh: () => void }) {
  const detail = useRead<Customer & { bookings: Visit[] }>(api, "/customers/" + id + "?view=summary");
  const row = detail.data;
  const [editing, edit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!row) return <ReadStatus state={detail} name="customer details"/>;
  if (row.id !== id) return <p role="alert">Customer details do not match the selection.</p>;
  const blocked = row.status === "BLOCKED";
  const action = blocked ? "Activate" : "Block";
  const update = async () => {
    if (busy || !window.confirm(action + " " + (row.name || row.phone) + " (" + row.phone + ")?")) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.patch("/customers/" + id + "/status", { status: blocked ? "ACTIVE" : "BLOCKED" });
      if (!res.success) return setError(res.error?.message || "Unable to update customer.");
      detail.retry();
      refresh();
    } finally { setBusy(false); }
  };
  return <>
    <div className="section">
      <div className="work-summary">
        <div><strong>{row.name || "Guest"}</strong><small>{row.phone} · {row.email || "No email"}</small></div>
        <Status value={row.isDeleted ? "DELETED" : row.status || "ACTIVE"}/>
      </div>
      {!row.isDeleted && <div className="row">
        {credits && <button className="button" onClick={() => edit(true)} disabled={editing}>Manage credits</button>}
        <button className={blocked ? "button secondary" : "button danger"} onClick={update} disabled={busy || editing}>{action}</button>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
    {editing && credits && !row.isDeleted && <CustomerCredits api={api} customer={row} onClose={() => edit(false)}/>}
    <div className="section">
      <h3>Recent bookings</h3>
      {!row.bookings?.length && <p className="muted">No bookings yet.</p>}
      {row.bookings?.map(b => <div className="work-summary" key={b._id}>
        <div><strong>{b.bookingNumber || b._id}</strong><small>{b.services?.[0]?.name} · {formatDate(b.scheduledDate)}</small></div>
        <Status value={b.status}/><strong>{currency.format(b.totalAmount)}</strong>
      </div>)}
    </div>
  </>;
}
