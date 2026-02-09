import { notFound } from "next/navigation";
import { SessionPage } from "@/components/session/session-page";
import { loadSession, loadWorkbenchData } from "@/lib/data";

export const dynamic = "force-dynamic";

interface SessionRouteProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function SessionRoute({ params }: SessionRouteProps) {
  const { id } = await params;
  const [session, data] = await Promise.all([loadSession(id), loadWorkbenchData()]);

  if (!session) {
    notFound();
  }

  return <SessionPage session={session} sessionCount={data.sessions.length} />;
}
