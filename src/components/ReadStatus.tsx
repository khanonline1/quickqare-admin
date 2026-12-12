import React from "react";

type State = { loading: boolean; error: string; retry: () => void; lastSuccess?: string };

export default function ReadStatus({ state, name }: { state: State; name: string }) {
  if (state.loading) return <p role="status" className="muted">Loading {name}…</p>;
  if (!state.error) return null;
  return (
    <div className="section" role="alert">
      <strong>Could not load {name}.</strong> {state.error}
      {state.lastSuccess && <p>Last successful period was {state.lastSuccess}.</p>}
      <button type="button" className="button secondary" onClick={state.retry}>Retry</button>
    </div>
  );
}
