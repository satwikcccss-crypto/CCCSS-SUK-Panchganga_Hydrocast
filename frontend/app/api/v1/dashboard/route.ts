import { NextResponse } from "next/server";
import { loadLatestPipelineState, loadRunById } from "@/lib/pipelineData";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
};

// run_id becomes a filename; restrict it to a simple token so "../" or absolute
// paths can never escape data/runs/.
const RUN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const requestedRunId = searchParams.get("run_id");

  // If a specific historical run is requested, serve it from local disk or live GitHub repo
  if (requestedRunId) {
    if (!RUN_ID_RE.test(requestedRunId)) {
      return NextResponse.json(
        { error: "Invalid run_id" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const runData = await loadRunById(requestedRunId);
    if (runData) {
      return NextResponse.json(runData, { headers: NO_STORE_HEADERS });
    }
  }

  // Serve the newest pipeline state (live GitHub raw or local disk, whichever is fresher)
  const latestData = await loadLatestPipelineState();
  if (latestData) {
    return NextResponse.json(latestData, { headers: NO_STORE_HEADERS });
  }

  // No pipeline data available — return a clean empty state
  return NextResponse.json(
    {
      ecmwf: {},
      stations: [],
      gauges: {},
      hydrograph: [],
      bridgeShivaji: { site: null, forecast: [] },
      bridgeRajaram: { site: null, forecast: [] },
      subbasins: [],
      runs_history: [],
      pipeline: {
        stage: "AWAITING_DATA",
        cycle: null,
        next_run_in_mins: null,
        components: {
          open_meteo: "OFFLINE",
          stage_rating: "OFFLINE",
          database: "OFFLINE",
          hec_hms: "OFFLINE",
        },
        steps: [],
        metrics: { avg_duration_s: 0, success_rate_pct: 0 },
      },
      status: {
        system: "awaiting_first_run",
        last_cycle: null,
      },
      logs: [],
    },
    { headers: NO_STORE_HEADERS }
  );
}
