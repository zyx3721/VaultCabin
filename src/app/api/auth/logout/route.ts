import { audit } from "@/server/audit";
import { clearSessionCookie, getSessionUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";

export const POST = apiRoute(async () => {
  const user = await getSessionUser();
  await clearSessionCookie();
  if (user) {
    await audit({
      userId: user.id,
      action: "auth.logout",
      resourceType: "session",
      resourceId: user.id,
    });
  }
  return ok({ success: true });
});