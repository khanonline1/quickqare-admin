import React, { useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { currency } from "../utils/format";
import { rangeQuery, indiaDate, type DateRange } from "../utils/reportRange";
import { useRead } from "../utils/useRead";
import ReadStatus from "./ReadStatus";

const metrics = {
  bookings: "Bookings", paid: "Paid orders", gmv: "Gross paid value",
  refunded: "Recorded refunds", completed: "Completed", cancelled: "Cancelled",
};
type Key = keyof typeof metrics;
type Counts = Record<Key, number>;
type Period = { start: string; end: string; totals: Counts; daily: (Counts & { date: string })[] };
type Report = { current: Period; previous: Period };
const keys = Object.keys(metrics) as Key[];
const money = (k: Key) => k === "gmv" || k === "refunded";
const value = (k: Key, n: number) => money(k) ? currency.format(n / 100) : n.toLocaleString("en-IN");

function exportReport(report: Report) {
  const rows = [["Period", "Date (IST)", ...keys.map(k => metrics[k] + (money(k) ? " (INR)" : ""))]];
  for (const period of ["current", "previous"] as const) {
    for (const day of report[period].daily) {
      rows.push([period, day.date, ...keys.map(k => money(k) ? (day[k] / 100).toFixed(2) : String(day[k]))]);
    }
  }
  const csv = rows.map(row => row.join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "quickqare-comparison-" + report.current.start + "-" + report.current.end + ".csv";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PeriodComparison({ api, dr }: { api: ApiClient; dr: DateRange }) {
  const [metric, choose] = useState<Key>("gmv");
  const label = indiaDate(dr.start) + " to " + indiaDate(dr.end) + " IST";
  const read = useRead<Report>(api, "/analytics/comparison?" + rangeQuery(dr), label);
  const report = read.data;
  if (!report) return <ReadStatus state={read} name="period comparison" />;
  const { current, previous } = report;
  const max = Math.max(1, ...current.daily.map(d => d[metric]), ...previous.daily.map(d => d[metric]));
  const ratios = [
    { name: "Payment rate", key: "paid" },
    { name: "Completion rate", key: "completed" },
    { name: "Cancellation rate", key: "cancelled" },
  ] as const;
  return <div className="insights">
    <section className="section">
      <div className="insight-head">
        <div><h3>Period comparison</h3><p>Compared with {previous.start} to {previous.end} IST</p></div>
        <button className="button secondary" onClick={() => exportReport(report)}>Export daily CSV</button>
      </div>
      <div className="insight-grid">
        {keys.map(k => {
          const a = current.totals[k], b = previous.totals[k];
          const change = b ? (a > b ? "+" : "") + ((a - b) / b * 100).toFixed(1) + "%" : "No baseline";
          return <button key={k} className="insight-tile" aria-pressed={metric === k} onClick={() => choose(k)}>
            <span>{metrics[k]}</span><strong>{value(k, a)}</strong>
            <span>{change} · Previous {value(k, b)}</span>
          </button>;
        })}
      </div>
      <div className="insight-ratios">
        {ratios.map(({ name, key }) => {
          const rate = (t: Counts) => t.bookings ? 100 * t[key] / t.bookings : null;
          const a = rate(current.totals), b = rate(previous.totals);
          return <div key={key}><span>{name}</span>
            <b>{a === null ? "—" : a.toFixed(1) + "%"}</b>
            <span>{a === null || b === null ? "No comparison" :
              (a > b ? "+" : "") + (a - b).toFixed(1) + " percentage points"}</span>
          </div>;
        })}
      </div>
      <p>Rates use all bookings as the denominator. Based on booking creation dates and current statuses. Refunds include amounts recorded as returned on paid orders.
        {current.end >= indiaDate(new Date()) && " Today and future dates may have incomplete data."}</p>
    </section>
    <section className="section">
      <div className="insight-head"><h3>{metrics[metric]} by day</h3>
        <p>Select a metric above to compare matching days.</p>
      </div>
      <div className="insight-scroll" tabIndex={0} role="region" aria-label="Daily comparison">
        <table className="table"><thead><tr><th>Selected day</th><th>Current</th><th>Comparison date</th><th>Previous</th><th>Difference</th></tr></thead>
          <tbody>{current.daily.map((day, i) => {
            const prior = previous.daily[i], a = day[metric], b = prior[metric];
            return <tr key={day.date}>
              <td>{day.date}</td><td>{value(metric, a)}<i style={{width: 100 * a / max + "%"}} /></td>
              <td>{prior.date}</td><td>{value(metric, b)}<i style={{width: 100 * b / max + "%"}} /></td>
              <td>{a > b ? "+" : ""}{value(metric, a - b)}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
  </div>;
}
