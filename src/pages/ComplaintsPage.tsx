import React from "react";
import type { ApiClient } from "../api/adminApi";
import { formatDateTime } from "../utils/format";
import { useRead } from "../utils/useRead";
import { FiltersBar, label, Panel, Status, useQueue, WorkList } from "../components/WorkQueue";
import ComplaintDetailsPage from "./ComplaintDetailsPage";

interface Complaint {
  id: string;
  orderId: string;
  issueType: string;
  description: string;
  status: string;
  refundAmount: number;
  reServiceScheduled: boolean;
  createdAt: string;
  order: {
    bookingNumber?: string;
    serviceName: string;
    scheduledDate: string;
    status: string;
    totalAmount: number;
  };
  user: {
    name: string;
    phone: string;
    email: string;
  };
}

type Page = { complaints: Complaint[]; pagination: { total: number; page: number; limit: number } };

export default function ComplaintsPage({ api, canUpdate, initialId }: { api: ApiClient; canUpdate: boolean; initialId?: string }) {
  const queue = useQueue("complaints");
  const open = queue.open;
  React.useEffect(() => {
    if (initialId && !window.history.state?.record) {
      const state = { ...window.history.state };
      delete state.monitorId;
      window.history.replaceState(state, "");
      open(initialId);
    }
  }, [initialId, open]);
  const params = queue.params;
  params.set("limit", "20");
  if (queue.filters.extra) params.set("issueType", queue.filters.extra);
  const list = useRead<Page>(api, "/complaints?" + params);
  const pagination = list.data?.pagination;
  return <>
    <FiltersBar queue={queue} placeholder="QQ reference, customer, service or issue" retry={list.retry}
      statuses={["SUBMITTED", "UNDER_REVIEW", "IN_PROGRESS", "RESOLVED", "CLOSED"]}
      extra={["Issue", ["SERVICE_NOT_COMPLETED","SERVICE_DELAYED","SERVICE_QUALITY_ISSUE",
        "PARTNER_BEHAVIOR","PAYMENT_ISSUE","APP_TECHNICAL_ISSUE","OTHER"]]} />
    <WorkList title="Complaints" queue={queue} read={list} count={list.data?.complaints.length ?? 0}
      meta={{pagination: pagination && {page:pagination.page, pageSize:pagination.limit, total:pagination.total}}}
      columns={["Customer","Booking","Issue","Status","Received (IST)","Actions"]}>
      {list.data?.complaints.map(c => <tr key={c.id}>
        <td data-label="Customer"><strong>{c.user.name}</strong><small>{c.user.phone}</small></td>
        <td data-label="Booking">{c.order?.bookingNumber || c.orderId || "—"}<small>{c.order?.serviceName}</small></td>
        <td data-label="Issue"><strong>{label(c.issueType)}</strong><small className="work-excerpt">{c.description}</small></td>
        <td data-label="Status"><Status value={c.status}/></td><td data-label="Received (IST)">{formatDateTime(c.createdAt)}</td>
        <td data-label="Actions"><button className="button secondary" onClick={() => queue.open(c.id)}
          aria-label={"View complaint " + c.id}>View</button></td>
      </tr>)}
    </WorkList>
    {queue.id && <Panel title="Complaint details" close={queue.close}>
      <ComplaintDetailsPage key={queue.id} complaintId={queue.id} api={api} canUpdate={canUpdate} onChange={list.retry}/>
    </Panel>}
  </>;
}
