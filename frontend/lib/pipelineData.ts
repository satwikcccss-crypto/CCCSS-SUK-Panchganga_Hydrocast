import fs from "fs";
import path from "path";

const DEFAULT_GITHUB_RAW_BASE =
  "https://raw.githubusercontent.com/satwikcccss-crypto/CCCSS-SUK-Panchganga_Hydrocast/main/frontend/public/data";

function getRemoteBase(): string {
  const configured = process.env.HYDROCAST_GITHUB_RAW_BASE || DEFAULT_GITHUB_RAW_BASE;
  return configured.replace(/\/+$/, "");
}

function shouldFetchRemote(): boolean {
  return process.env.DISABLE_REMOTE_DATA !== "1" && process.env.NODE_ENV !== "test";
}

function readFirstExistingJson<T>(candidates: string[]): T | null {
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
      }
    } catch (err) {
      console.error(`Failed to read JSON file ${file}:`, err);
    }
  }
  return null;
}

async function fetchRemoteJson<T>(relativePath: string, timeoutMs = 4500): Promise<T | null> {
  if (!shouldFetchRemote()) return null;
  const cleanRel = relativePath.replace(/^\/+/, "");
  const url = `${getRemoteBase()}/${cleanRel}`;
  try {
    const res = await fetch(url, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`Remote fetch fallback triggered for ${cleanRel}:`, err);
    return null;
  }
}

function parseCycleOrderKey(item: any): number {
  const endTs = Date.parse(item?.status?.last_cycle?.end_time || "");
  if (!Number.isNaN(endTs)) return endTs;

  const startTs = Date.parse(item?.status?.last_cycle?.start_time || item?.start_time || "");
  if (!Number.isNaN(startTs)) return startTs;

  const cid = String(item?.cycle_id || item?.run_id || "");
  const match = /^CYC_(\d{4})(\d{2})(\d{2})_(\d{2})z/i.exec(cid);
  if (match) {
    const [, y, m, d, h] = match;
    return Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h));
  }
  return 0;
}

function pickNewerState<T>(remoteData: T | null, localData: T | null): T | null {
  if (remoteData && localData) {
    return parseCycleOrderKey(remoteData) >= parseCycleOrderKey(localData)
      ? remoteData
      : localData;
  }
  return remoteData ?? localData;
}

function pickNewerHistory(remoteList: any[] | null, localList: any[] | null): any[] {
  const rValid = Array.isArray(remoteList) && remoteList.length > 0 ? remoteList : null;
  const lValid = Array.isArray(localList) && localList.length > 0 ? localList : null;
  if (rValid && lValid) {
    const rTop = parseCycleOrderKey(rValid[0]);
    const lTop = parseCycleOrderKey(lValid[0]);
    if (rTop !== lTop) return rTop > lTop ? rValid : lValid;
    return rValid.length >= lValid.length ? rValid : lValid;
  }
  return rValid ?? lValid ?? [];
}

export async function loadRunsHistory(): Promise<any[]> {
  const localHistory = readFirstExistingJson<any[]>([
    path.join(process.cwd(), "public", "data", "runs_history.json"),
    path.join(process.cwd(), "..", "data", "runs", "runs_index.json"),
    path.join(process.cwd(), "data", "runs", "runs_index.json"),
  ]);

  const remoteHistory = await fetchRemoteJson<any[]>("runs_history.json");
  return pickNewerHistory(remoteHistory, localHistory);
}

export async function loadRunById(runId: string): Promise<any | null> {
  const localRun = readFirstExistingJson<any>([
    path.join(process.cwd(), "..", "data", "runs", `${runId}.json`),
    path.join(process.cwd(), "public", "data", "runs", `${runId}.json`),
    path.join(process.cwd(), "data", "runs", `${runId}.json`),
  ]);

  const remoteRun = await fetchRemoteJson<any>(`runs/${runId}.json`);
  const chosen = pickNewerState(remoteRun, localRun);
  if (!chosen) return null;

  if (!Array.isArray(chosen.runs_history) || chosen.runs_history.length === 0) {
    const history = await loadRunsHistory();
    if (history.length > 0) chosen.runs_history = history;
  }
  return chosen;
}

export async function loadLatestPipelineState(): Promise<any | null> {
  const localState = readFirstExistingJson<any>([
    path.join(process.cwd(), "..", "data", "openmeteo_dss", "latest_pipeline_state.json"),
    path.join(process.cwd(), "public", "data", "latest_pipeline_state.json"),
    path.join(process.cwd(), "data", "openmeteo_dss", "latest_pipeline_state.json"),
  ]);

  const remoteState = await fetchRemoteJson<any>("latest_pipeline_state.json");
  const chosen = pickNewerState(remoteState, localState);
  if (!chosen) return null;

  if (!Array.isArray(chosen.runs_history) || chosen.runs_history.length === 0) {
    const history = await loadRunsHistory();
    if (history.length > 0) chosen.runs_history = history;
  }
  return chosen;
}
