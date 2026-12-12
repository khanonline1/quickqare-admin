import React, { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { exactCurrency } from "../utils/format";

type BookingAlert = {
  id: string;
  customer: string;
  service: string;
  scheduledDate?: string;
  scheduledTime?: string;
  scheduledStartAt?: string | null;
  totalAmount?: number;
};

type Alerts = { count: number; bookings: BookingAlert[] };

const REFRESH_MS = 30_000;
const CHANGED_EVENT = "qq:bookings-changed";

/** Call after changing a booking, so the bell updates at once. */
export const notifyBookingsChanged = () => window.dispatchEvent(new Event(CHANGED_EVENT));

function visitLabel(alert: BookingAlert) {
  const date = new Date(alert.scheduledDate || "");
  const day = Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return [day, alert.scheduledTime].filter(Boolean).join(", ");
}

const visitPassed = (alert: BookingAlert) =>
  Boolean(alert.scheduledStartAt) && new Date(alert.scheduledStartAt as string).getTime() < Date.now();

/**
 * The bell in the top bar: a red count of paid bookings that have no partner,
 * checked every 30 seconds. Picking one opens it on the Bookings page.
 */
export default function AlertBell({
  api,
  onOpenBooking,
}: {
  api: ApiClient;
  onOpenBooking: (id: string) => void;
}) {
  const [alerts, setAlerts] = useState<Alerts>({ count: 0, bookings: [] });
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    const res = await api.get<Alerts>("/bookings/alerts");
    // A failed check keeps what was there rather than clearing the warning.
    if (res.success && res.data) setAlerts(res.data);
  }, [api]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      // A background tab catches up when it is looked at again (focus, below).
      if (document.visibilityState !== "hidden") void refresh();
    }, REFRESH_MS);
    window.addEventListener(CHANGED_EVENT, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(CHANGED_EVENT, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  const label = alerts.count
    ? `${alerts.count} booking${alerts.count === 1 ? " needs" : "s need"} a partner`
    : "No alerts";

  return (
    <div className="alert-bell">
      <button
        className="theme-toggle"
        onClick={() => {
          setOpen((value) => !value);
          void refresh();
        }}
        aria-label={label}
        aria-expanded={open}
        title={label}
      >
        <svg viewBox="0 0 20 20" fill="currentColor" width="18" height="18">
          <path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zM10 18a3 3 0 01-3-3h6a3 3 0 01-3 3z" />
        </svg>
        {alerts.count > 0 && <span className="alert-badge">{alerts.count > 99 ? "99+" : alerts.count}</span>}
      </button>

      {open && (
        <>
          <div className="alert-backdrop" onClick={() => setOpen(false)} />
          <div className="alert-menu" role="dialog" aria-label="Alerts">
            <div className="alert-menu-title">
              {alerts.count ? `No partner found (${alerts.count})` : "Alerts"}
            </div>
            {alerts.count === 0 && <div className="alert-empty">Nothing needs your attention.</div>}
            {alerts.bookings.map((alert) => (
              <button
                key={alert.id}
                className="alert-item"
                onClick={() => {
                  setOpen(false);
                  onOpenBooking(alert.id);
                }}
              >
                <strong>
                  {alert.service} for {alert.customer}
                </strong>
                <span className="alert-item-sub">
                  {visitLabel(alert)} · paid {exactCurrency.format(alert.totalAmount || 0)}
                </span>
                {visitPassed(alert) && <span className="alert-overdue">Visit time has passed</span>}
              </button>
            ))}
            {alerts.count > alerts.bookings.length && (
              <div className="alert-empty">
                Showing the {alerts.bookings.length} soonest. Filter Bookings by “No partner found” to see all.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
