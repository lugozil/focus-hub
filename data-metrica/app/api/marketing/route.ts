import { NextResponse } from "next/server";
import { sessionFromRequest, verifySessionValue } from "@/lib/auth.ts";
import { getMarketingData } from "@/lib/data.ts";
import { isValidRange, previousPeriod } from "@/lib/dates.ts";
import type { DateRange } from "@/lib/types.ts";

/**
 * GET /api/marketing?since=YYYY-MM-DD&until=YYYY-MM-DD&cmp=prev|custom|off[&cmpSince&cmpUntil]
 * Devuelve Meta + GHL cruzados para el rango y el período de comparación.
 */
export async function GET(request: Request) {
  if (!(await verifySessionValue(sessionFromRequest(request)))) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const current = { since: params.get("since") ?? "", until: params.get("until") ?? "" };
  if (!isValidRange(current)) {
    return NextResponse.json({ ok: false, error: "invalid-range" }, { status: 400 });
  }
  const cmp = params.get("cmp") ?? "prev";
  let compare: DateRange | null = null;
  if (cmp === "prev") compare = previousPeriod(current);
  else if (cmp === "custom") {
    const custom = { since: params.get("cmpSince") ?? "", until: params.get("cmpUntil") ?? "" };
    if (!isValidRange(custom)) return NextResponse.json({ ok: false, error: "invalid-compare-range" }, { status: 400 });
    compare = custom;
  }

  try {
    const data = await getMarketingData(current, compare);
    return NextResponse.json({ ok: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Error al armar los datos del dashboard", error);
    return NextResponse.json({ ok: false, error: "server-error" }, { status: 500 });
  }
}
