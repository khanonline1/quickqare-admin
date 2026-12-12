import ReadStatus from "../components/ReadStatus";
import { useRead } from "../utils/useRead";
import React, { useMemo, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import { currency } from "../utils/format";

type GstFigures = {
  bookingCount: number;
  baseAmount: number;
  gstAmount: number;
  totalAmount: number;
  // Refunds on record (owed or paid back) and what is left after them.
  refundedAmount: number;
  refundedGstAmount: number;
  netGstAmount: number;
  netTotalAmount: number;
};

type GstRow = GstFigures & { date: string };

type GstReport = {
  startDate: string;
  endDate: string;
  timezone: string;
  summary: GstFigures;
  rows: GstRow[];
};

import { customRange, indiaDate, resolvePreset } from "../utils/reportRange";

const csvEscape = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, "\"\"")}"`;
  return text;
};

export default function AuditPage({ api }: { api: ApiClient }) {
  const [initial] = useState(() => resolvePreset("30d"));
  const [startDate, setStartDate] = useState(() => indiaDate(initial.start));
  const [endDate, setEndDate] = useState(() => indiaDate(initial.end));
  const valid = Boolean(customRange(startDate, endDate));
  const read = useRead<GstReport>(api, valid ? `/reports/gst?start=${startDate}&end=${endDate}` : null,
    `${startDate} to ${endDate} IST`);
  const report = read.data?.startDate === startDate && read.data.endDate === endDate &&
    read.data.timezone === "Asia/Kolkata" ? read.data : null;

  const csvData = useMemo(() => {
    if (!report) return "";
    const lines = [
      ["Start Date", report.startDate],
      ["End Date", report.endDate],
      ["Timezone", report.timezone],
      [],
      ["Summary"],
      ["Bookings", report.summary.bookingCount],
      ["Base Amount", report.summary.baseAmount.toFixed(2)],
      ["GST Amount", report.summary.gstAmount.toFixed(2)],
      ["Refunded GST", report.summary.refundedGstAmount.toFixed(2)],
      ["Net GST", report.summary.netGstAmount.toFixed(2)],
      ["Total Amount", report.summary.totalAmount.toFixed(2)],
      ["Refunded Amount", report.summary.refundedAmount.toFixed(2)],
      ["Net Total Amount", report.summary.netTotalAmount.toFixed(2)],
      [],
      [
        "Date",
        "Bookings",
        "Base Amount",
        "GST Amount",
        "Refunded GST",
        "Net GST",
        "Total Amount",
        "Refunded Amount",
        "Net Total Amount",
      ],
      ...report.rows.map((row) => [
        row.date,
        row.bookingCount,
        row.baseAmount.toFixed(2),
        row.gstAmount.toFixed(2),
        row.refundedGstAmount.toFixed(2),
        row.netGstAmount.toFixed(2),
        row.totalAmount.toFixed(2),
        row.refundedAmount.toFixed(2),
        row.netTotalAmount.toFixed(2),
      ]),
    ];

    return lines
      .map((row) => row.map((cell) => csvEscape(cell)).join(","))
      .join("\n");
  }, [report]);

  const downloadCsv = () => {
    if (!report) return;
    const blob = new Blob([csvData], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gst-report-${report.startDate}_to_${report.endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="section">
        <h3>GST Audit</h3>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <label>
            Start
            <input
              className="input"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <label>
            End
            <input
              className="input"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </label>
          <button className="button" onClick={read.retry} disabled={!valid || read.loading}>
            {read.loading ? "Loading..." : "Fetch"}
          </button>
          <button className="button" onClick={downloadCsv} disabled={!report}>
            Download CSV
          </button>
        </div>
        <p className="muted">
          Paid bookings only, grouped by booking date. Refunds (owed or paid back) are taken off, with the
          tax inside them. Timezone: {report?.timezone || "Asia/Kolkata"}.
        </p>
      </div>

      {!valid && <p role="alert">Choose a valid start and end date in order.</p>}
      <ReadStatus name="GST report" state={read} />
      {read.data && !report && <p role="alert">The returned period or timezone does not match. Fetch the report again.</p>}
      {report && <>
      <div className="card-grid">
        <div className="card">
          <div className="label">Bookings</div>
          <div className="value">{report?.summary.bookingCount ?? "-"}</div>
        </div>
        <div className="card">
          <div className="label">Base Amount</div>
          <div className="value">{currency.format(report?.summary.baseAmount || 0)}</div>
        </div>
        <div className="card">
          <div className="label">GST Amount</div>
          <div className="value">{currency.format(report?.summary.gstAmount || 0)}</div>
        </div>
        <div className="card">
          <div className="label">Refunded GST</div>
          <div className="value">{currency.format(report?.summary.refundedGstAmount || 0)}</div>
        </div>
        <div className="card">
          <div className="label">Net GST</div>
          <div className="value">{currency.format(report?.summary.netGstAmount || 0)}</div>
        </div>
        <div className="card">
          <div className="label">Total Amount</div>
          <div className="value">{currency.format(report?.summary.totalAmount || 0)}</div>
        </div>
        <div className="card">
          <div className="label">Refunded Amount</div>
          <div className="value">{currency.format(report?.summary.refundedAmount || 0)}</div>
        </div>
        <div className="card">
          <div className="label">Net Total</div>
          <div className="value">{currency.format(report?.summary.netTotalAmount || 0)}</div>
        </div>
      </div>

      <div className="section">
        <h3>Daily Breakdown</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Bookings</th>
              <th>Base Amount</th>
              <th>GST Amount</th>
              <th>Refunded GST</th>
              <th>Net GST</th>
              <th>Total Amount</th>
              <th>Refunded Amount</th>
              <th>Net Total</th>
            </tr>
          </thead>
          <tbody>
            {(report?.rows || []).map((row) => (
              <tr key={row.date}>
                <td>{row.date}</td>
                <td>{row.bookingCount}</td>
                <td>{currency.format(row.baseAmount || 0)}</td>
                <td>{currency.format(row.gstAmount || 0)}</td>
                <td>{currency.format(row.refundedGstAmount || 0)}</td>
                <td>{currency.format(row.netGstAmount || 0)}</td>
                <td>{currency.format(row.totalAmount || 0)}</td>
                <td>{currency.format(row.refundedAmount || 0)}</td>
                <td>{currency.format(row.netTotalAmount || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>}
    </>
  );
}
