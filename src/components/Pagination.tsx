import React from "react";
import type { ApiMeta } from "../types/admin";

export default function Pagination({ meta, onPage }: { meta: ApiMeta; onPage: (page: number) => void }) {
  const page = meta.pagination?.page || 1;
  const total = meta.pagination?.total || 0;
  const pageSize = meta.pagination?.pageSize || 10;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="pagination">
      <span className="pagination-info" aria-live="polite">
        Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </span>
      <div className="pagination-controls">
        <button
          className="button secondary sm"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          ← Prev
        </button>
        <label className="qq-page">Page
          {totalPages === 1 ? 1 : <select aria-label="Go to page" value={page} onChange={e => onPage(Number(e.target.value))}>
            {Array.from(new Set([1, ...Array.from({length: 9}, (_, i) => page + i - 4)
              .filter(n => n > 0 && n <= totalPages), totalPages])).map(n => <option key={n} value={n}>{n}</option>)}
          </select>} of {totalPages}
        </label>
        <button
          className="button secondary sm"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          Next →
        </button>
      </div>
    </div>
  );
}
