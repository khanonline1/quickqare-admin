import ReadStatus from "../components/ReadStatus";
import { useRead } from "../utils/useRead";
import React, { useState } from "react";
import type { ApiClient } from "../api/adminApi";

const POLICY_TYPES = [
  { key: "about",          label: "About Us",                    group: "Customer" },
  { key: "terms",          label: "Terms & Conditions",          group: "Customer" },
  { key: "privacy",        label: "Privacy Policy",              group: "Customer" },
  { key: "refund",         label: "Cancellation & Refund",       group: "Customer" },
  { key: "anti_discrimination", label: "Anti-discrimination Policy", group: "Customer" },
  { key: "partner_terms",  label: "Partner Terms & Conditions",  group: "Partner"  },
  { key: "partner_privacy",label: "Partner Privacy Policy",      group: "Partner"  },
];

export default function PoliciesPage({ api }: { api: ApiClient }) {
  const [activeTab, setActiveTab] = useState(POLICY_TYPES[0].key);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const read = useRead<{ type: string; content: string }>(api, `/policies/${activeTab}`);
  const loaded = read.data?.type === activeTab && typeof read.data.content === "string";
  const content = draft ?? read.data?.content ?? "";
  const dirty = draft !== null && draft !== read.data?.content;
  const canSave = loaded && !saving && dirty && Boolean(content.trim());

  const selectTab = (next: string) => {
    if (next === activeTab || saving) return;
    if (dirty && !window.confirm("Discard unsaved changes to this policy?")) return;
    setDraft(null);
    setActiveTab(next);
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const res = await api.post(`/policies/${activeTab}`, { content });
      if (res.success) {
        setDraft(null);
        read.retry();
        alert("Policy updated successfully");
      } else {
        alert(res.error?.message || "Failed to update policy");
      }
    } catch {
      alert("Error saving policy");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="section">
      <h3>About Us & Policies</h3>
      <p className="muted">Manage policy content displayed in the customer and partner apps.</p>

      {["Customer", "Partner"].map((group) => (
        <div key={group} style={{ marginBottom: "0.75rem" }}>
          <p className="muted" style={{ marginBottom: "0.4rem", fontSize: "0.8rem", textTransform: "uppercase", letterSpacing: "0.05em" }}>{group}</p>
          <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
            {POLICY_TYPES.filter((t) => t.group === group).map((tab) => (
              <button
                key={tab.key}
                className={`button ${activeTab === tab.key ? "" : "secondary"}`}
                onClick={() => selectTab(tab.key)}
                disabled={saving}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      ))}

      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <ReadStatus state={read} name="policy" />
        {read.data && !loaded && <p role="alert">The response did not match this policy. <button className="button secondary" onClick={read.retry}>Retry</button></p>}
        {loaded && (
          <textarea
            className="input"
            style={{ width: "100%", minHeight: "400px", fontFamily: "inherit", padding: "1rem", lineHeight: "1.6", resize: "vertical" }}
            value={content}
            disabled={saving} onChange={(e) => setDraft(e.target.value)}
            placeholder={`Enter ${POLICY_TYPES.find(t => t.key === activeTab)?.label} here...`}
          />
        )}

        <div className="row">
          <button
            className="button"
            onClick={handleSave}
            disabled={!canSave}
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}
