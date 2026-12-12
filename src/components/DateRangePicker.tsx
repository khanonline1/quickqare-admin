import React, { useState } from "react";
import { customRange, indiaDate, presets, resolvePreset, type DateRange, type Preset } from "../utils/reportRange";

export default function DateRangePicker({ value, onChange }: {
  value: DateRange; onChange: (range: DateRange) => void;
}) {
  const [editing, setEditing] = useState(value.key === "custom");
  const [from, setFrom] = useState(() => indiaDate(value.start));
  const [to, setTo] = useState(() => indiaDate(value.end));
  const custom = customRange(from, to);

  return (
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      <span className="muted">Period (IST)</span>
      {(Object.keys(presets) as Preset[]).map((key) => (
        <button key={key} type="button" aria-pressed={key === value.key}
          className={`filter-pill${key === value.key ? " active" : ""}`}
          onClick={() => {
            setEditing(key === "custom");
            if (key !== "custom") onChange(resolvePreset(key));
          }}>
          {presets[key]}
        </button>
      ))}
      {editing && (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <input aria-label="Start date" type="date" className="input" value={from}
            style={{ width: 150 }} onChange={(e) => setFrom(e.target.value)} />
          <input aria-label="End date" type="date" className="input" value={to}
            style={{ width: 150 }} onChange={(e) => setTo(e.target.value)} />
          <button className="button" disabled={!custom} onClick={() => custom && onChange(custom)}>Apply</button>
          {!custom && <span role="alert">Choose a valid start and end date in order.</span>}
        </div>
      )}
    </div>
  );
}
