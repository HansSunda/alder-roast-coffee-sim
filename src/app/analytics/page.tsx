import { loadAnalyticsDataset } from "@/lib/analytics-loader";
import { AnalyticsWorkbenchClient } from "@/components/AnalyticsWorkbenchClient";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const dataset = await loadAnalyticsDataset();
  return <AnalyticsWorkbenchClient data={dataset as never} />;
}
