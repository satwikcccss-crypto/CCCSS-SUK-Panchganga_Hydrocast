import { NextResponse } from "next/server";
import { loadRunsHistory } from "@/lib/pipelineData";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rawLimit = Number(searchParams.get("limit") || "50");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.trunc(rawLimit), 1), 300)
    : 50;

  const recordedRuns = await loadRunsHistory();

  const normalized = recordedRuns
    .map((r: any) => {
      const cycleId = r.cycle_id || r.run_id;
      return {
        ...r,
        run_id: r.run_id || cycleId,
        cycle_id: cycleId,
        duration_seconds: r.duration_seconds ?? 0,
        peak_discharge_m3s: r.peak_discharge_m3s ?? 0,
        status: r.status || "completed",
      };
    })
    .filter((r: any) => Boolean(r.cycle_id))
    .sort((a: any, b: any) => {
      const ta = Date.parse(a.start_time || "") || 0;
      const tb = Date.parse(b.start_time || "") || 0;
      if (tb !== ta) return tb - ta;
      return String(b.cycle_id).localeCompare(String(a.cycle_id));
    })
    .slice(0, limit);

  return NextResponse.json(normalized, { headers: NO_STORE_HEADERS });
}
