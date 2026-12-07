import { audit } from "@/server/audit";
import { requireUser } from "@/server/auth/session";
import { prisma } from "@/server/db/client";
import { apiRoute, ok } from "@/server/http/response";

export const DELETE = apiRoute(async () => {
  const user = await requireUser();
  const deleted = await prisma.externalIdentity.deleteMany({
    where: { provider: "wecom", userId: user.id },
  });

  if (deleted.count > 0) {
    await audit({
      userId: user.id,
      action: "auth.wecom.unbind",
      resourceType: "user",
      resourceId: user.id,
    });
  }

  return ok({ success: true });
});
