import React, { useEffect, useState } from "react";
import type { ApiClient } from "../api/adminApi";

type FreePartner = {
  id: string;
  name: string;
  phone: string;
  rating: number | null;
  inArea: boolean;
  distanceKm: number | null;
};

type FreePartners = { assignable: boolean; teamSize: number; partners: FreePartner[] };

const optionLabel = (p: FreePartner) =>
  [
    p.name || "Partner",
    p.phone,
    p.distanceKm === null ? "" : `${p.distanceKm} km`,
    p.rating ? `★ ${p.rating.toFixed(1)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * Choose who gets a booking, from the partners who are free at that time.
 * Typing an ID stays possible for someone who isn't listed (the server still
 * checks them, and warns about a day off).
 */
export default function PartnerPicker({
  api,
  bookingId,
  refreshKey,
  value,
  onChange,
}: {
  api: ApiClient;
  bookingId: string;
  /** Changes when the booking does, so the list is fetched again. */
  refreshKey: string;
  value: string;
  onChange: (partnerId: string) => void;
}) {
  const [data, setData] = useState<FreePartners | null>(null);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    let current = true; // a slow answer for an earlier booking is ignored
    setError("");
    void api.get<FreePartners>(`/bookings/${bookingId}/free-partners`).then((res) => {
      if (!current) return;
      if (res.success && res.data) setData(res.data);
      else setError(res.error?.message || "Couldn't load the partner list.");
    });
    return () => {
      current = false;
    };
  }, [api, bookingId, refreshKey]);

  const switchMode = () => {
    setTyping((on) => !on);
    onChange("");
  };

  if (typing) {
    return (
      <>
        <input className="input" placeholder="Partner ID" value={value} onChange={(e) => onChange(e.target.value.trim())} />
        <button type="button" className="link-button" onClick={switchMode}>
          Back to the list
        </button>
      </>
    );
  }

  const inArea = data?.partners.filter((p) => p.inArea) ?? [];
  const elsewhere = data?.partners.filter((p) => !p.inArea) ?? [];

  return (
    <>
      {error ? (
        <div className="muted">{error}</div>
      ) : !data ? (
        <div className="muted">Checking who is free…</div>
      ) : !data.assignable ? (
        <div className="muted">This booking can't be assigned.</div>
      ) : data.partners.length === 0 ? (
        <div className="muted">No partner is free at this time.</div>
      ) : (
        <select aria-label="Free partners" style={{ width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose a free partner ({data.partners.length})</option>
          {inArea.length > 0 && (
            <optgroup label="In this area">
              {inArea.map((p) => (
                <option key={p.id} value={p.id}>{optionLabel(p)}</option>
              ))}
            </optgroup>
          )}
          {elsewhere.length > 0 && (
            <optgroup label="Other areas">
              {elsewhere.map((p) => (
                <option key={p.id} value={p.id}>{optionLabel(p)}</option>
              ))}
            </optgroup>
          )}
        </select>
      )}
      {data?.assignable && data.teamSize > 1 && (
        <div className="muted">This job usually needs {data.teamSize} people. Assigning here sends one.</div>
      )}
      {data?.assignable !== false && (
        <button type="button" className="link-button" onClick={switchMode}>
          Not in the list? Enter an ID
        </button>
      )}
    </>
  );
}
