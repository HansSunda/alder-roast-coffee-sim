import { NextResponse } from "next/server";
import { loadAnalyticsDataset } from "@/lib/analytics-loader";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await loadAnalyticsDataset();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load analytics summary";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
