import { useRead } from "../utils/useRead";
import { useQueue, WorkList } from "../components/WorkQueue";
import React, { useState } from "react";
import type { ApiClient } from "../api/adminApi";

type Lead = {
  _id: string;
  name: string;
  phone: string;
  status: "NEW" | "CONTACTED" | "CONVERTED" | "REJECTED";
  notes: string;
  createdAt: string;
};

const STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "NEW", label: "New" },
  { value: "CONTACTED", label: "Contacted" },
  { value: "CONVERTED", label: "Converted" },
  { value: "REJECTED", label: "Rejected" },
];

const STATUS_TAG_CLASS: Record<string, string> = {
  NEW: "tag tag-info",
  CONTACTED: "tag tag-orange",
  CONVERTED: "tag tag-active",
  REJECTED: "tag tag-closed",
};

export default function PartnerLeadsPage({ api }: { api: ApiClient }) {
  const queue = useQueue("partner-leads");
  const statusFilter = queue.filters.status;
  const setStatusFilter = (status: string) => queue.update({ status });
  const [error, setError] = useState("");
  const list = useRead<{ leads: Lead[]; total: number; page: number; limit: number }>(
    api, "/partner-leads?limit=20&" + queue.params);
  const leads = list.data?.leads ?? [];
  const updateStatus = async (id: string, status: Lead["status"]) => {
    try {
      const res = await api.patch(`/partner-leads/${id}/status`, { status });
      if (!res.success) { setError(res.error?.message || "Failed to update status."); return; }
      setError("");
      list.retry();
    } catch {
      setError("Failed to update status.");
    }
  };

  return (
    <div className="section">
      <h3>Professional Leads</h3>
      <p className="muted">
        Phone numbers left on the public "Register as a Professional" web page. Call them back and update the status below.
      </p>

      <div className="filter-bar" style={{ marginTop: 16, marginBottom: 16 }}>
        <div className="tag-filter">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              className={`filter-pill${statusFilter === opt.value ? " active" : ""}`}
              onClick={() => setStatusFilter(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      <WorkList title="Leads" queue={queue} read={list} count={leads.length}
        columns={["Name","Phone","Submitted","Status","Action"]}
        meta={{pagination: list.data && {page:list.data.page, pageSize:list.data.limit, total:list.data.total} || undefined}}>
            {leads.map((lead) => (
              <tr key={lead._id}>
                <td data-label="Name">{lead.name || <span className="muted">—</span>}</td>
                <td data-label="Phone">
                  <a href={`tel:${lead.phone}`}>{lead.phone}</a>
                </td>
                <td data-label="Submitted" className="muted">{new Date(lead.createdAt).toLocaleString("en-IN")}</td>
                <td data-label="Status">
                  <span className={STATUS_TAG_CLASS[lead.status] || "tag"}>{lead.status}</span>
                </td>
                <td data-label="Action">
                  <div className="row" style={{ gap: 6 }}>
                    {lead.status === "NEW" && (
                      <button className="button sm" onClick={() => updateStatus(lead._id, "CONTACTED")}>
                        Mark Contacted
                      </button>
                    )}
                    {lead.status === "CONTACTED" && (
                      <>
                        <button className="button success sm" onClick={() => updateStatus(lead._id, "CONVERTED")}>
                          Converted
                        </button>
                        <button className="button secondary sm" onClick={() => updateStatus(lead._id, "REJECTED")}>
                          Not Interested
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
      </WorkList>
    </div>
  );
}
