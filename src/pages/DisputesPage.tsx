import React, { useRef, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { decimalInput } from "../utils/decimalInput";
import { refundBalance } from "../utils/refund";
import { useRead } from "../utils/useRead";
import ReadStatus from "../components/ReadStatus";
import { exactCurrency, formatDateTime } from "../utils/format";
import Pagination from "../components/Pagination";

export default function DisputesPage({ api }: { api: ApiClient }) {
  const [page, setPage] = useState(1);
  const [id, setId] = useState("");
  const list = useRead<any[]>(api, `/disputes?page=${page}`);
  const detail = useRead<any>(api, id ? `/disputes/${id}` : null);
  const selected = detail.data;
  const choose = (next: string) => {
    if (next === id) detail.retry();
    setId(next);
  };
  return (
    <>
      <div className="section">
        <ReadStatus state={list} name="disputes" />
        {list.data && <>
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Booking</th>
              <th>Customer</th>
              <th>Partner</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((row) => (
              <tr key={row._id}>
                <td>{row._id}</td>
                <td>{row.bookingId?.bookingNumber || row.bookingId?._id || "-"}</td>
                <td>{row.customerId?.name || row.customerId?.phone || "-"}</td>
                <td>{row.partnerId?.name || "-"}</td>
                <td><span className="tag">{row.status}</span></td>
                <td><button className="button secondary" onClick={() => choose(row._id)}>View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination meta={list.meta} onPage={setPage} />
        </>}
      </div>

      {id && <ReadStatus name="dispute details" state={detail} />}
      {selected && (selected._id !== id
        ? <p role="alert">Dispute details do not match. Reopen the case.</p>
        : <DisputeDecision key={id} api={api} selected={selected}
            refresh={() => { detail.retry(); list.retry(); }} />)}
    </>
  );
}

function DisputeDecision({ api, selected, refresh }: { api: ApiClient; selected: any; refresh: () => void }) {
  const [resolution, setResolution] = useState("NO_ACTION");
  const [notes, setNotes] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const balance = refundBalance(selected.bookingId);
  const amount = decimalInput(refundAmount);
  const isRefund = resolution === "REFUND";
  const valid = !isRefund || (amount >= 1 && amount <= balance.remaining);
  const reference = selected.bookingId?.bookingNumber || selected.bookingId?._id || selected._id;

  const resolveDispute = async () => {
    if (busy.current || !valid || selected.status === "RESOLVED") return;
    if (isRefund && !window.confirm(`Resolve ${reference} and record a refund of ${exactCurrency.format(amount)}?`)) return;
    busy.current = true;
    setSaving(true);
    try {
      const res = await api.post(`/disputes/${selected._id}/resolve`, {
        resolution, notes: notes.trim(), ...(isRefund ? { refundAmountInr: amount } : {})
      });
      if (res.success || res.error?.code === "ALREADY_RESOLVED") refresh();
      else alert(res.error?.message || "Could not resolve dispute.");
    } catch {
      alert("Unable to confirm the decision. Check the case before retrying.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="section">
      <h3>{selected.status === "RESOLVED" ? "Resolved" : "Resolve Dispute"} · {reference}</h3>
      <p>{selected.customerId?.name || selected.customerId?.phone} · {selected.description}</p>
      <p className="muted">Paid {exactCurrency.format(balance.paid)} · Already owed or paid back {exactCurrency.format(balance.recorded)} · Remaining {exactCurrency.format(balance.remaining)}</p>
      {selected.status === "RESOLVED" ? (
        <p>{String(selected.resolution).replace(/_/g, " ")} · {formatDateTime(selected.resolvedAt)}</p>
      ) : (
        <>
          <div className="row">
            <select value={resolution} disabled={saving} onChange={(e) => { setResolution(e.target.value); setRefundAmount(""); }}>
              <option value="NO_ACTION">No Action</option>
              <option value="REFUND">Refund</option>
              <option value="PENALTY">Penalty</option>
            </select>
            <input className="input" placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            {resolution === "REFUND" && (
              <input className="input" placeholder="Refund amount" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} />
            )}
            <button className="button" onClick={resolveDispute} disabled={saving || !valid}>{saving ? "Saving…" : "Resolve"}</button>
          </div>
          {resolution === "REFUND" && (
            <p className="muted" style={{ marginBottom: 0 }}>
              {!valid && <strong>Enter at least ₹1, up to the remaining balance, with up to two decimals. </strong>}
              The refund is recorded on the booking (never more than the customer paid) and waits in
              Payments → Customer Refunds for finance to pay.
            </p>
          )}
        </>
      )}
    </div>
  );
}
