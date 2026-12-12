import { useCallback, useEffect, useState } from "react";
import type { ApiClient } from "../api/adminApi";
import type { ApiMeta } from "../types/admin";

type Result<T> = { data: T; meta: ApiMeta };
type Snapshot<T> = {
  key: string; revision: number; client: ApiClient; result: Result<T> | null; error: string;
  lastSuccess?: string;
};

// A snapshot belongs to exactly one client, set of URLs and refresh. Hide old
// data immediately, before the effect runs. Commit grouped metrics together.
function useRequest<T>(api: ApiClient, paths: string[], batch: boolean, label: string, retainOnRefresh = false) {
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const retry = useCallback(() => setRevision((n) => n + 1), []);
  const key = JSON.stringify(paths);
  const enabled = paths.length > 0;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    async function load() {
      try {
        const urls: string[] = JSON.parse(key);
        const responses = await Promise.all(urls.map((url) => api.get<unknown>(url)));
        if (cancelled) return;
        const failure = responses.find((res) => !res.success || res.data == null);
        if (failure) throw new Error(failure.error?.message || "Data unavailable.");
        const data = (batch ? responses.map((item) => item.data) : responses[0].data) as T;
        setSnapshot({ key, revision, client: api, result: { data, meta: responses[0].meta ?? {} },
          error: "", lastSuccess: label });
      } catch (error) {
        if (cancelled) return;
        setSnapshot((prev) => ({ key, revision, client: api, result: null,
          error: error instanceof Error && error.message ? error.message : "Data unavailable.",
          lastSuccess: prev?.lastSuccess }));
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [api, key, revision, batch, label, enabled]);

  const current = snapshot?.key === key && snapshot.revision === revision && snapshot.client === api ? snapshot : null;
  // Optional background polling can retain a snapshot only for the same
  // signed-in client and URL while the replacement request is pending.
  const previous = retainOnRefresh && !current && snapshot?.client === api && snapshot.key === key
    ? snapshot.result : null;
  return {
    data: current?.result?.data ?? previous?.data ?? null, meta: current?.result?.meta ?? {},
    loading: enabled && !current, error: current?.error ?? "", retry,
    lastSuccess: snapshot?.lastSuccess
  };
}

export function useRead<T>(api: ApiClient, path: string | null, label = "", retainOnRefresh = false) {
  return useRequest<T>(api, path ? [path] : [], false, label, retainOnRefresh);
}

export function useBatch<T extends unknown[]>(api: ApiClient, paths: string[], label: string) {
  return useRequest<T>(api, paths, true, label);
}
