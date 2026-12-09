import { redirect } from "next/navigation";
import { SessionActivity } from "@/components/auth/session-activity";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionUser, hasSessionCookie } from "@/server/auth/session";
import { SESSION_ACTIVITY_PING_MS } from "@/server/config/session-ttl";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) {
    redirect((await hasSessionCookie()) ? "/login?reason=expired" : "/login");
  }

  return (
    <AppShell user={user}>
      <SessionActivity intervalMs={SESSION_ACTIVITY_PING_MS} />
      {children}
    </AppShell>
  );
}