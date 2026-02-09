import { OverviewPage } from "@/components/overview/overview-page";
import { loadWorkbenchData } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await loadWorkbenchData();
  return <OverviewPage data={data} />;
}
