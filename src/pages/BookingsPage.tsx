import React, { useEffect, useRef, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { decimalInput } from "../utils/decimalInput";
import { refundBalance } from "../utils/refund";
import { useRead } from "../utils/useRead";
import { currency, exactCurrency, formatDateTime } from "../utils/format";
import { FiltersBar, Panel, useDraftGuard, Status, useQueue, WorkList } from "../components/WorkQueue";
import { formatDate } from "../utils/format";
import { notifyBookingsChanged } from "../components/AlertBell";
import PartnerPicker from "../components/PartnerPicker";

import DateRangePicker from "../components/DateRangePicker";
import { customRange, indiaDate, resolvePreset, type Preset } from "../utils/reportRange";
import ReadStatus from "../components/ReadStatus";

// ─── RESCHEDULE ────────────────────────────────────────────────────────────────

const RESCHEDULE_REASONS = [
  "Due to an unforeseen emergency with your assigned professional",
  "Due to a scheduling conflict on our end",
  "Due to adverse weather conditions in your area",
  "Due to a technical issue with our operations",
  "Due to high service demand in your area",
] as const;

const RESCHEDULE_ELIGIBLE = new Set([
  "SEARCHING", "ASSIGNED", "CONFIRMED", "PARTNER_ACCEPTED", "ON_THE_WAY", "ARRIVED",
]);

// ─── HELPERS ───────────────────────────────────────────────────────────────────

function partnerLabel(partner: any) {
  if (!partner) return "-";
  const name = String(partner.name || "").trim();
  const phone = String(partner.phone || "").trim();
  if (name && phone) return `${name} (${phone})`;
  return name || phone || partner._id || "-";
}

// Human labels for the partner on-site issue codes (must match the backend's
// PARTNER_REPORT_ISSUE_TYPES in booking.controller.js).
const REPORT_ISSUE_LABELS: Record<string, string> = {
  CUSTOMER_ASKED_LATER:   "Customer asked to come later",
  CUSTOMER_NOT_AVAILABLE: "Customer not available at location",
  CUSTOMER_NOT_REACHABLE: "Customer not picking up call",
  WRONG_ADDRESS:          "Address wrong / not found",
  OTHER:                  "Other issue",
};

export default function BookingsPage({
  api,
  openBooking, canRefund = false,
}: {
  api: ApiClient;
  canRefund?: boolean;
  openBooking?: { id: string; at: number } | null;
}) {
  const queue = useQueue("bookings");
  const [preset, from, to] = queue.period.split("|");
  const dr = (preset === "custom" ? customRange(from, to) :
    resolvePreset((preset || "30d") as Exclude<Preset, "custom">)) ?? resolvePreset("30d");
  const params = queue.params;
  params.set("start", dr.start.toISOString());
  params.set("end", dr.end.toISOString());
  if (queue.filters.extra) params.set("payment", queue.filters.extra);
  const list = useRead<any[]>(api, `/bookings?${params}`);
  const open = queue.open;
  useEffect(() => {
    if (openBooking) open(openBooking.id);
  }, [openBooking, open]);

  return (
    <>
      <FiltersBar queue={queue} placeholder="QQ reference, name, phone or ID"
        statuses={["PENDING_APPROVAL","PENDING_PAYMENT","PENDING_ASSIGNMENT","QUEUED","SEARCHING","ASSIGNED",
          "CONFIRMED","NO_PARTNER_AVAILABLE","PARTNER_ACCEPTED","ON_THE_WAY","ARRIVED","IN_PROGRESS",
          "COMPLETED","CANCELLED","NEEDS_RESCHEDULING"]}
        extra={["Payment", ["PAID","PENDING","FAILED"]]} retry={list.retry}>
        <DateRangePicker key={queue.period} value={dr} onChange={range => {
          queue.update({});
          queue.setPeriod([range.key, indiaDate(range.start), indiaDate(range.end)].join("|"));
        }} />
      </FiltersBar>
      <WorkList title="Bookings" queue={queue} read={list} count={list.data?.length ?? 0}
        columns={["Booking","Customer","Partner","Status","Visit (IST)","Total","Actions"]}>
        {list.data?.map(row => <tr key={row._id}>
          <td data-label="Booking"><strong>{row.bookingNumber || row._id}</strong><small>{row.primaryService?.name || row.services?.[0]?.name || row.serviceCategory}</small></td>
          <td data-label="Customer">{row.user?.name || "Guest"}<small>{row.user?.phone}</small></td>
          <td data-label="Partner">{row.partner?.name || "Unassigned"}<small>{row.pincode}</small></td>
          <td data-label="Status"><Status value={row.status}/></td>
          <td data-label="Visit (IST)">{formatDate(row.scheduledDate)}<small>{row.scheduledTime}</small></td>
          <td data-label="Total"><strong>{currency.format(row.totalAmount || 0)}</strong><small>{row.payment?.status}</small></td>
          <td data-label="Actions"><button className="button secondary" aria-label={"View booking " + (row.bookingNumber || row._id)}
            onClick={() => open(row._id)}>View</button></td>
        </tr>)}
      </WorkList>
      {queue.id && <Panel title="Booking Details" close={queue.close}>
        <BookingDetail key={queue.id + queue.sequence} id={queue.id} api={api} canRefund={canRefund} refreshList={list.retry} />
      </Panel>}
    </>
  );
}

// The key above scopes every draft, modal, request and message to one opening.
function BookingDetail({ api, id, canRefund, refreshList }: {
  api: ApiClient; id: string; canRefund: boolean; refreshList: () => void;
}) {
  const detail = useRead<any>(api, `/bookings/${id}`);
  const selected = detail.data;
  const submitting = useRef(false);
  const [refunding, setRefunding] = useState(false);
  const balance = refundBalance(selected);
  const [assign, setAssign] = useState({ partnerId: "", reason: "" });
  const [cancelReason, setCancelReason] = useState("");
  const [forceCancelReason, setForceCancelReason] = useState("");
  const [forceCancelMsg, setForceCancelMsg] = useState("");
  // Both cancel cards share this. On: whatever the customer paid is recorded
  // as a refund owed (it then waits in Payments → Customer Refunds). Off: e.g.
  // the customer was at fault and nothing is due back.
  const [refundOnCancel, setRefundOnCancel] = useState(true);
  const [refund, setRefund] = useState({ amountInr: "", reason: "" });
  const [showReschedule, setShowReschedule] = useState(false);
  const [rescheduleReason, setRescheduleReason] = useState(RESCHEDULE_REASONS[0] as string);
  const [rescheduleSaving, setRescheduleSaving] = useState(false);
  const [rescheduleMsg, setRescheduleMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [startCodeMsg, setStartCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useDraftGuard(Boolean(assign.partnerId || assign.reason || cancelReason || forceCancelReason ||
    refund.amountInr || refund.reason || !refundOnCancel));
  const assignPartner = async () => {
    if (!selected) return;
    // Surface the server's refusal (wrong gender for a women-only category,
    // overloaded partner, unassignable status) instead of silently reloading.
    let res = await api.post<any>(`/bookings/${selected._id}/assign`, assign);
    // The partner blocked that day off — fine only if they've agreed to come.
    if (!res.success && res.error?.code === "PARTNER_DAY_OFF") {
      if (!window.confirm(`${res.error.message}.\n\nCheck with them first. Assign anyway?`)) return;
      res = await api.post<any>(`/bookings/${selected._id}/assign`, { ...assign, assignAnyway: true });
    }
    if (!res.success) { alert(res.error?.message || "Assign failed"); return; }
    setAssign({ partnerId: "", reason: "" });
    detail.retry();
    refreshList();
    notifyBookingsChanged();
  };

  // Shown after a cancel that left a refund owed, so it isn't forgotten.
  // What is owed is the total on record minus anything refunded earlier.
  const refundOwedNote = (data: any) => {
    const owed = (data?.refundAmount || 0) - (data?.refundedAmount || 0);
    return data?.refundStatus === "PENDING" && owed > 0
      ? ` A refund of ${exactCurrency.format(owed)} is recorded — pay it from Payments → Customer Refunds.`
      : "";
  };

  // Asked before either cancel goes through: it can't be undone, and the
  // customer and partner are told at once.
  const confirmCancel = () =>
    window.confirm(
      `Cancel booking ${selected?._id}?\n\n` +
        "The customer and the partner are told straight away, and it can't be undone.\n" +
        (refundOnCancel
          ? "Whatever the customer paid will be recorded as a refund owed."
          : "No refund will be recorded.")
    );

  const cancelBooking = async () => {
    if (!selected) return;
    if (cancelReason.trim().length < 3) { alert("Enter a reason (at least 3 characters)"); return; }
    if (!confirmCancel()) return;
    const res = await api.post<any>(`/bookings/${selected._id}/cancel`, { reason: cancelReason.trim(), refund: refundOnCancel });
    if (!res.success) { alert(res.error?.message || "Cancel failed"); return; }
    setCancelReason("");
    setRefundOnCancel(true);
    const note = refundOwedNote(res.data);
    if (note) alert(`Booking cancelled.${note}`);
    detail.retry();
    refreshList();
    notifyBookingsChanged();
  };

  const requestRefund = async () => {
    if (!selected || !canRefund || submitting.current) return;
    const amountInr = decimalInput(refund.amountInr);
    const reason = refund.reason.trim();
    if (!(amountInr >= 1 && amountInr <= balance.remaining) || reason.length < 3) {
      alert("Enter at least ₹1 within the remaining balance, up to two decimal places, and a reason of at least 3 characters.");
      return;
    }
    if (!window.confirm(
      `Record ${exactCurrency.format(amountInr)} for ${selected.user?.name || "customer"} on ${selected.bookingNumber || id}?\n\nFinance will receive this refund request.`
    )) return;
    submitting.current = true;
    setRefunding(true);
    try {
      const res = await api.post(`/bookings/${id}/refund`, {
        amountInr, reason, expectedRefundTotalInr: balance.recorded
      });
      if (!res.success) {
        if (res.error?.code === "REFUND_CONFLICT") {
          setRefund({ amountInr: "", reason: "" });
          detail.retry();
        }
        alert(res.error?.message || "Refund request failed. Check the history before retrying.");
        return;
      }
      setRefund({ amountInr: "", reason: "" });
      detail.retry();
      refreshList();
      alert("Refund recorded. Review it in Payments → Customer Refunds.");
    } catch {
      alert("The outcome is unknown. Check the booking history before retrying.");
    } finally {
      submitting.current = false;
      setRefunding(false);
    }
  };

  const forceCancel = async () => {
    if (!selected) return;
    if (!forceCancelReason.trim() || forceCancelReason.trim().length < 3) {
      setForceCancelMsg("Reason must be at least 3 characters.");
      return;
    }
    if (!confirmCancel()) return;
    setForceCancelMsg("");
    const res = await api.post<any>(`/bookings/${selected._id}/force-cancel`, {
      reason: forceCancelReason.trim(),
      refund: refundOnCancel,
    });
    if (res.success) {
      setForceCancelReason("");
      setRefundOnCancel(true);
      setForceCancelMsg(`Booking force-cancelled.${refundOwedNote(res.data)}`);
      detail.retry();
      refreshList();
      notifyBookingsChanged();
    } else {
      setForceCancelMsg(res.error?.message || "Force cancel failed.");
    }
  };

  // 5 wrong start codes lock the job (it unlocks by itself 30 min later);
  // support can unlock it straight away once they've confirmed the code.
  const resetStartCode = async () => {
    if (!selected) return;
    setStartCodeMsg(null);
    const res = await api.post(`/bookings/${selected._id}/reset-start-code`, {});
    if (res.success) {
      setStartCodeMsg({ ok: true, text: "Start code unlocked — the partner can try again." });
      detail.retry();
    } else {
      setStartCodeMsg({ ok: false, text: res.error?.message || "Couldn't reset the start code." });
    }
  };

  const requestReschedule = async () => {
    if (!selected) return;
    setRescheduleSaving(true);
    setRescheduleMsg(null);
    const res = await api.post(`/bookings/${selected._id}/request-reschedule`, { reason: rescheduleReason });
    setRescheduleSaving(false);
    if (res.success) {
      setRescheduleMsg({ ok: true, text: "Reschedule requested. Customer has been notified." });
      detail.retry();
      refreshList();
    } else {
      setRescheduleMsg({ ok: false, text: res.error?.message || "Failed to request reschedule." });
    }
  };

  const closeRescheduleModal = () => {
    setShowReschedule(false);
    setRescheduleReason(RESCHEDULE_REASONS[0]);
    setRescheduleMsg(null);
  };

  if (!selected) return <ReadStatus state={detail} name="booking details" />;
  if (selected._id !== id) return <p role="alert">Booking details do not match the selection. Reopen the booking.</p>;

  return (
    <>
      {selected && (
        <div className="section">
          <div className="work-summary">
            <div><strong>{selected.primaryService?.name || selected.services?.[0]?.name || selected.serviceCategory || "Visit"}</strong>
              <small>{formatDate(selected.scheduledDate)} · {selected.scheduledTime} IST · {selected.pincode}</small></div>
            <div><strong>{exactCurrency.format(selected.totalAmount || 0)}</strong><small>{selected.payment?.status}</small></div>
          </div>
          <div className="row">
            <div className="card" style={{ flex: 1 }}>
              <div className="label">Booking</div>
              <div className="value">{selected.bookingNumber || selected._id}</div>
              <div className="muted">Status: {selected.status}</div>
              <div className="muted">Created: {formatDateTime(selected.createdAt)}</div>
              {selected.refundStatus && selected.refundStatus !== "NONE" && (
                <div className="muted">
                  Refund: {selected.refundStatus} · {exactCurrency.format(selected.refundAmount || 0)}
                </div>
              )}
            </div>
            <div className="card" style={{ flex: 1 }}>
              <div className="label">Customer</div>
              <div className="value">{selected.user?.name || "-"}</div>
              <div className="muted">{selected.user?.phone}</div>
              <div className="muted">{selected.user?.email}</div>
            </div>
            <div className="card" style={{ flex: 1 }}>
              <div className="label">Partner</div>
              <div className="value">{selected.partner?.name || "-"}</div>
              <div className="muted">{selected.partner?.phone || "-"}</div>
            </div>
          </div>

          {(selected.partner?.selfieUrl || selected.startSelfieUrl) && (
            <div className="row" style={{ marginTop: 16 }}>
              <div className="card" style={{ flex: 1 }}>
                <div className="label">Selfie Verification</div>
                <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
                  Compare the onboarding photo with the live selfie taken at the customer's location.
                </div>
                <div style={{ display: "flex", gap: 24 }}>
                  <div style={{ textAlign: "center" }}>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Onboarding photo</div>
                    {selected.partner?.selfieUrl ? (
                      <a href={selected.partner.selfieUrl} target="_blank" rel="noreferrer">
                        <img src={selected.partner.selfieUrl} alt="Onboarding selfie" style={{ width: 150, height: 150, objectFit: "cover", borderRadius: 8 }} />
                      </a>
                    ) : (
                      <div className="muted" style={{ width: 150, paddingTop: 60 }}>Not available</div>
                    )}
                  </div>
                  <div style={{ textAlign: "center" }}>
                    <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>On-site selfie</div>
                    {selected.startSelfieUrl ? (
                      <>
                        <a href={selected.startSelfieUrl} target="_blank" rel="noreferrer">
                          <img
                            src={selected.startSelfieUrl}
                            alt="On-site selfie"
                            style={{
                              width: 150, height: 150, objectFit: "cover", borderRadius: 8,
                              border: selected.startSelfieFlagged ? "3px solid #dc2626" : undefined,
                            }}
                          />
                        </a>
                        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                          {selected.startSelfieAt ? formatDateTime(selected.startSelfieAt) : ""}
                        </div>
                        {typeof selected.startSelfieDistanceMeters === "number" ? (
                          <div
                            style={{
                              fontSize: 12, marginTop: 2, fontWeight: 600,
                              color: selected.startSelfieFlagged ? "#dc2626" : "#16a34a",
                            }}
                          >
                            {selected.startSelfieFlagged ? "⚠ " : ""}
                            Taken {selected.startSelfieDistanceMeters >= 1000
                              ? `${(selected.startSelfieDistanceMeters / 1000).toFixed(1)} km`
                              : `${selected.startSelfieDistanceMeters} m`} from customer location
                          </div>
                        ) : (
                          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                            GPS unavailable at capture
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="muted" style={{ width: 150, paddingTop: 60 }}>Not uploaded yet</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {(selected.partnerReports?.length > 0) && (
            <div className="row" style={{ marginTop: 16 }}>
              <div className="card" style={{ flex: 1, borderLeft: "4px solid #f59e0b" }}>
                <div className="label" style={{ color: "var(--warning-text)" }}>
                  ⚠ Partner On-Site Reports ({selected.partnerReports.length})
                </div>
                <div className="muted" style={{ fontSize: 13, marginBottom: 10 }}>
                  The partner flagged a problem at the customer's location. Follow up — no fee or status
                  change was applied automatically.
                </div>
                <div style={{ display: "grid", gap: 8 }}>
                  {[...selected.partnerReports].reverse().map((rep: any, i: number) => (
                    <div
                      key={rep._id || `${rep.createdAt}-${i}`}
                      style={{ padding: "8px 10px", borderRadius: 8, background: "rgba(245,158,11,0.10)" }}
                    >
                      <div style={{ fontWeight: 600, fontSize: 14 }}>
                        {REPORT_ISSUE_LABELS[rep.issueType] || rep.issueType}
                      </div>
                      {rep.note && rep.note !== REPORT_ISSUE_LABELS[rep.issueType] ? (
                        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{rep.note}</div>
                      ) : null}
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        By {partnerLabel(rep.partner)} · at status {rep.statusAtReport || "-"} ·{" "}
                        {rep.createdAt ? formatDateTime(rep.createdAt) : "-"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Wraps, so on a phone these stack instead of being squeezed. */}
          <div className="row" style={{ marginTop: 16, flexWrap: "wrap" }}>
            <div className="card" style={{ flex: "1 1 260px" }}>
              <div className="label">Assign a Partner</div>
              <PartnerPicker
                key={selected._id}
                api={api}
                bookingId={selected._id}
                refreshKey={`${selected.status}:${selected.partner?._id || ""}`}
                value={assign.partnerId}
                onChange={(partnerId) => setAssign((current) => ({ ...current, partnerId }))}
              />
              <input className="input" placeholder="Reason" aria-label="Assignment reason" value={assign.reason} onChange={(e) => setAssign({ ...assign, reason: e.target.value })} />
              <button className="button" onClick={assignPartner} disabled={!assign.partnerId}>Assign</button>
            </div>
            <div className="card" style={{ flex: "1 1 260px" }}>
              <div className="label">Cancel Booking</div>
              <input className="input" placeholder="Reason" aria-label="Cancellation reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
              {/* flexDirection: the global `label` rule stacks children in a column */}
              <label className="checkbox-row" style={{ cursor: "pointer", flexDirection: "row" }}>
                <input type="checkbox" checked={refundOnCancel} onChange={(e) => setRefundOnCancel(e.target.checked)} />
                <span className="checkbox-label">Refund the customer in full (if they paid)</span>
              </label>
              <button className="button danger" onClick={cancelBooking} disabled={refunding || selected.status === "CANCELLED" || selected.status === "COMPLETED"}>Cancel</button>
            </div>
            {canRefund && <div className="card" style={{ flex: "1 1 260px" }}>
              <div className="label">Request Refund</div>
              <p className="muted">Paid {exactCurrency.format(balance.paid)} · Already owed or paid back {exactCurrency.format(balance.recorded)} · Remaining {exactCurrency.format(balance.remaining)}</p>
              <input className="input" placeholder="Amount INR" aria-label="Refund amount in rupees" value={refund.amountInr} onChange={(e) => setRefund({ ...refund, amountInr: e.target.value })} />
              <input className="input" placeholder="Reason" aria-label="Refund reason" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
              <button className="button warning" onClick={requestRefund} disabled={refunding || balance.remaining < 1}>{refunding ? "Recording…" : "Refund"}</button>
            </div>}
          </div>

          <div className="row" style={{ marginTop: 12 }}>
            <div className="card" style={{ flex: 1, borderLeft: "4px solid #dc2626" }}>
              <div className="label" style={{ color: "var(--danger-text)" }}>Force Cancel</div>
              <div className="muted" style={{ marginBottom: 8, fontSize: 13 }}>
                Cancels the booking from any status. Frees the assigned partner, cancels pending timers, and notifies the customer.
                Cannot cancel COMPLETED or already-CANCELLED bookings.
              </div>
              <input
                className="input"
                placeholder="Reason (required, min 3 chars)"
                aria-label="Force cancellation reason" value={forceCancelReason}
                onChange={(e) => { setForceCancelReason(e.target.value); setForceCancelMsg(""); }}
              />
              <label className="checkbox-row" style={{ cursor: "pointer", flexDirection: "row" }}>
                <input type="checkbox" checked={refundOnCancel} onChange={(e) => setRefundOnCancel(e.target.checked)} />
                <span className="checkbox-label">Refund the customer in full (if they paid)</span>
              </label>
              {forceCancelMsg && (
                <div style={{ fontSize: 13, marginTop: 4, color: forceCancelMsg.includes("force-cancelled") ? "#16a34a" : "#dc2626" }}>
                  {forceCancelMsg}
                </div>
              )}
              <button
                className="button danger"
                style={{ marginTop: 8 }}
                onClick={forceCancel}
                disabled={refunding || selected.status === "CANCELLED" || selected.status === "COMPLETED"}
              >
                Force Cancel Booking
              </button>
              {(selected.status === "CANCELLED" || selected.status === "COMPLETED") && (
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  Not available for {selected.status} bookings.
                </div>
              )}
            </div>
            <div className="card" style={{ flex: 1, borderLeft: "4px solid #f59e0b" }}>
              <div className="label" style={{ color: "var(--warning-text)" }}>Request Reschedule</div>
              <div className="muted" style={{ marginBottom: 8, fontSize: 13 }}>
                Flags this booking as needing rescheduling and notifies the customer to pick a new slot.
                Only available while the booking is active.
              </div>
              <button
                className="button warning"
                onClick={() => { setRescheduleMsg(null); setShowReschedule(true); }}
                disabled={!RESCHEDULE_ELIGIBLE.has(selected.status)}
              >
                Request Reschedule
              </button>
              {!RESCHEDULE_ELIGIBLE.has(selected.status) && (
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  Not available for {selected.status} bookings.
                </div>
              )}
            </div>
          </div>

          {(selected.startCodeAttempts || 0) > 0 && !["COMPLETED", "CANCELLED"].includes(selected.status) && (
            <div className="card" style={{ marginTop: 16, borderLeft: "4px solid #dc2626" }}>
              <div className="label" style={{ color: "var(--danger-text)" }}>Start Code</div>
              <div className="muted" style={{ marginBottom: 8, fontSize: 13 }}>
                Wrong start-code attempts: {selected.startCodeAttempts} of 5
                {selected.startCodeLockedAt
                  ? ` — locked since ${formatDateTime(selected.startCodeLockedAt)} (unlocks by itself after 30 min)`
                  : ""}
                . Unlock only after confirming with the customer.
              </div>
              <button className="button danger" onClick={resetStartCode}>
                Reset start code
              </button>
              {startCodeMsg && (
                <div style={{ fontSize: 13, marginTop: 6, color: startCodeMsg.ok ? "#16a34a" : "#dc2626" }}>
                  {startCodeMsg.text}
                </div>
              )}
            </div>
          )}

          <div className="section" style={{ marginTop: 16 }}>
            <h3>Assignment Audit</h3>
            {(selected.assignmentAudit || []).length ? (
              <div style={{ display: "grid", gap: 12 }}>
                {selected.assignmentAudit.map((item: any, index: number) => (
                  <div key={`${item.createdAt || index}-${item.event || index}`} className="card">
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <div>
                        <div className="label">{item.event || "ASSIGNMENT_EVENT"}</div>
                        <div className="muted">Stage {item.stage || "-"}</div>
                        <div className="muted">{formatDateTime(item.createdAt)}</div>
                      </div>
                      <div className="muted">
                        Selected: {partnerLabel(item.selectedPartnerId)}
                      </div>
                    </div>
                    <div className="muted" style={{ marginTop: 8 }}>
                      Pincodes searched: {(item.searchedPincodes || []).join(", ") || "-"}
                    </div>
                    {item.notes ? <div className="muted" style={{ marginTop: 6 }}>{item.notes}</div> : null}
                    {(item.candidates || []).length ? (
                      <div style={{ marginTop: 12 }}>
                        <table className="table">
                          <thead>
                            <tr>
                              <th>Partner</th>
                              <th>Score</th>
                              <th>Skill</th>
                              <th>Distance</th>
                              <th>Jobs</th>
                              <th>Rating</th>
                              <th>Fairness</th>
                              <th>Reliability</th>
                              <th>Primary Pincode</th>
                              <th>Auto Accept</th>
                            </tr>
                          </thead>
                          <tbody>
                            {item.candidates.map((candidate: any, candidateIndex: number) => (
                              <tr key={`${candidate.partnerId?._id || candidate.partnerId || candidateIndex}`}>
                                <td>{partnerLabel(candidate.partnerId)}</td>
                                <td>{candidate.score ?? "-"}</td>
                                <td>{candidate.skillMatchLevel ?? "-"}</td>
                                <td>{candidate.distanceMeters ?? "-"}</td>
                                <td>{candidate.activeJobs ?? "-"}</td>
                                <td>{candidate.rating ?? "-"}</td>
                                <td>{candidate.fairnessScore ?? "-"}</td>
                                <td>{candidate.reliabilityScore ?? "-"}</td>
                                <td>{candidate.inPrimaryPincode ? "Yes" : "No"}</td>
                                <td>{candidate.autoAccept ? "Yes" : "No"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="muted" style={{ marginTop: 8 }}>No candidate rows recorded for this step.</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">No assignment audit recorded yet.</p>
            )}
          </div>

          {(selected.estimateItems?.length > 0) && (
            <div className="section" style={{ marginTop: 16 }}>
              <div className="section-header" style={{ marginBottom: 12 }}>
                <h3 style={{ margin: 0 }}>Partner Estimate</h3>
                <span className={`tag ${
                  selected.estimateStatus === "approved" ? "tag-active" :
                  selected.estimateStatus === "rejected" ? "tag-blocked" :
                  selected.estimateStatus === "pending" ? "tag-pending" : ""
                }`}>
                  {(selected.estimateStatus || "none").toUpperCase()}
                </span>
              </div>
              {selected.estimateSubmittedAt && (
                <div className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
                  Submitted: {formatDateTime(selected.estimateSubmittedAt)}
                  {selected.estimateApprovedAt && ` · Approved: ${formatDateTime(selected.estimateApprovedAt)}`}
                  {selected.estimateRejectedAt && ` · Rejected: ${formatDateTime(selected.estimateRejectedAt)}`}
                </div>
              )}
              <table className="table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Unit Price</th>
                    <th>Qty</th>
                    <th>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.estimateItems.map((item: any, i: number) => (
                    <tr key={item.serviceId || i}>
                      <td>{item.name}</td>
                      <td>{currency.format(item.price || 0)}</td>
                      <td>{item.quantity}</td>
                      <td>{currency.format(item.lineTotal || 0)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3} style={{ textAlign: "right", fontWeight: 600 }}>Estimate Total</td>
                    <td style={{ fontWeight: 600 }}>{currency.format(selected.estimateTotal || 0)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          <div className="section" style={{ marginTop: 16 }}>
            <h3>Timeline</h3>
            <ul>
              {(selected.timeline || []).map((item: any) => (
                <li key={item._id}>{formatDateTime(item.createdAt)} - {item.eventType}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {showReschedule && selected && (
        <Panel title="Request reschedule" compact close={() => !rescheduleSaving && closeRescheduleModal()}>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>
                Booking <strong>{selected._id}</strong> · current status:{" "}
                <span className="tag tag-pending" style={{ fontSize: 11 }}>{selected.status}</span>
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)" }}>
                The customer will be notified and asked to pick a new date and time.
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 13, fontWeight: 600, display: "block", marginBottom: 6 }}>
                Reason for rescheduling
              </label>
              <select aria-label="Reason for rescheduling"
                className="input"
                value={rescheduleReason}
                onChange={(e) => { setRescheduleReason(e.target.value); setRescheduleMsg(null); }}
              >
                {RESCHEDULE_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            {rescheduleMsg && (
              <div style={{
                fontSize: 13,
                padding: "8px 12px",
                borderRadius: 8,
                marginBottom: 12,
                background: rescheduleMsg.ok ? "rgba(16,185,129,0.12)" : "rgba(239,68,68,0.12)",
                color: rescheduleMsg.ok ? "#10b981" : "#ef4444",
              }}>
                {rescheduleMsg.text}
              </div>
            )}

            <div className="modal-actions">
              <button className="button secondary" onClick={closeRescheduleModal} disabled={rescheduleSaving}>
                Cancel
              </button>
              <button className="button warning" onClick={requestReschedule} disabled={rescheduleSaving || rescheduleMsg?.ok}>
                {rescheduleSaving ? "Sending…" : "Confirm Reschedule"}
              </button>
            </div>
        </Panel>
      )}
    </>
  );
}
