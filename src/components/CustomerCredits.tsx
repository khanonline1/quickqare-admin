import { useDraftGuard } from "./WorkQueue";
import React, { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { currency } from "../utils/format";

type Wallet = {
  balance: number;
  maxPerEntry: number;
  transactions: {
    _id: string;
    amount: number;
    type: "credit" | "debit";
    reason: string;
    description?: string;
    createdAt: string;
  }[];
};

const REASONS: Record<string, string> = {
  referral_reward: "Referral reward",
  booking_payment: "Used on a booking",
  booking_refund: "Returned from a cancelled booking",
  expired: "Expired",
  adjustment: "Admin",
};

/** One customer's QuickQare credits: balance, add / remove, history. */
export default function CustomerCredits({
  api,
  customer,
  onClose,
}: {
  api: ApiClient;
  customer: { id: string; name?: string; phone?: string };
  onClose: () => void;
}) {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useDraftGuard(Boolean(amount || note));
  const load = useCallback(async () => {
    setError("");
    const res = await api.get<Wallet>(`/customers/${customer.id}/wallet`);
    if (res.success) setWallet(res.data);
    else setError(res.error?.message || "Unable to load credits");
  }, [api, customer.id]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (direction: "add" | "remove") => {
    const value = Number(amount);
    const who = customer.name || customer.phone || "this customer";
    if (!Number.isInteger(value) || value < 1) return setError("Enter a whole amount in rupees.");
    if (note.trim().length < 3) return setError("Enter a reason.");
    const question =
      direction === "add" ? `Add ₹${value} credits to ${who}?` : `Remove ₹${value} credits from ${who}?`;
    if (!window.confirm(question)) return;

    setBusy(true);
    setError("");
    const res = await api.post<Wallet>(`/customers/${customer.id}/wallet`, {
      direction,
      amount: value,
      note: note.trim(),
    });
    setBusy(false);
    if (!res.success) return setError(res.error?.message || "Unable to update credits");
    setWallet(res.data);
    setAmount("");
    setNote("");
  };

  return (
    <div className="section">
      <div className="row">
        <strong>
          Credits: {customer.name || "-"} ({customer.phone})
        </strong>
        <span className="tag">Balance {wallet ? currency.format(wallet.balance) : "…"}</span>
        <button className="button secondary" disabled={busy} onClick={() => { if ((!amount && !note) || window.confirm("Discard unsaved credit changes?")) onClose(); }}>Close credits</button>
      </div>

      <div className="row">
        <input
          className="input"
          aria-label="Credit amount" type="number"
          min={1}
          max={wallet?.maxPerEntry}
          placeholder={wallet ? `Amount (max ₹${wallet.maxPerEntry})` : "Amount"}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <input
          className="input"
          aria-label="Credit adjustment reason" maxLength={200}
          placeholder="Reason, e.g. Partner arrived late"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button className="button" disabled={busy || !wallet} onClick={() => submit("add")}>Add credits</button>
        <button className="button danger" disabled={busy || !wallet?.balance} onClick={() => submit("remove")}>
          Remove
        </button>
      </div>
      {error && <p style={{ color: "var(--danger-text)" }}>{error}</p>}

      {!wallet && error && <button className="button secondary" onClick={load}>Retry</button>}
      {wallet && (
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Reason</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {wallet.transactions.map((t) => (
              <tr key={t._id}>
                <td>{new Date(t.createdAt).toLocaleString("en-IN")}</td>
                <td>{REASONS[t.reason] || t.reason}</td>
                <td>{(t.reason === "adjustment" && t.description) || "-"}</td>
                <td>
                  {t.type === "credit" ? "+" : "−"}
                  {currency.format(t.amount)}
                </td>
              </tr>
            ))}
            {!wallet.transactions.length && (
              <tr>
                <td colSpan={4}>No credits yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
