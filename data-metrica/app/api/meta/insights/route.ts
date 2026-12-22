import { NextResponse } from "next/server";
import { sessionFromRequest, verifySessionValue } from "@/lib/auth.ts";
import { getMetaInsights } from "@/lib/data.ts";
import { isValidRange } from "@/lib/dates.ts";
import type { InsightsLevel, TimeIncrement } from "@/lib/types.ts";

const LEVELS = new Set<InsightsLevel>(["account", "campaign", "ad"]);
const INCREMENTS = new Set<TimeIncrement>(["1", "7", "monthly", "all_days"]);

/**
 * GET /api/meta/insights?level=account|campaign|ad&since=YYYY-MM-DD&until=YYYY-MM-DD&time_increment=1|7|monthly|all_days
 * Insights de Meta normalizados (spend, reach, impressions, clicks, ctr, landing page views y leads del píxel).
 */
export async function GET(request: Request) {
  if (!(await verifySessionValue(sessionFromRequest(request)))) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const level = (params.get("level") ?? "account") as InsightsLevel;
  const increment = (params.get("time_increment") ?? "1") as TimeIncrement;
  const range = { since: params.get("since") ?? "", until: params.get("until") ?? "" };
  if (!LEVELS.has(level)) return NextResponse.json({ ok: false, error: "invalid-level" }, { status: 400 });
  if (!INCREMENTS.has(increment)) return NextResponse.json({ ok: false, error: "invalid-time-increment" }, { status: 400 });
  if (!isValidRange(range)) return NextResponse.json({ ok: false, error: "invalid-range" }, { status: 400 });

  const result = await getMetaInsights(level, range, increment);
  return NextResponse.json(result, { status: result.ok ? 200 : 502, headers: { "Cache-Control": "private, no-store" } });
}
