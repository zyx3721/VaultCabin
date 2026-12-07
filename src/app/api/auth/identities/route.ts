import { requireUser } from "@/server/auth/session";
import { prisma } from "@/server/db/client";
import { apiRoute, ok } from "@/server/http/response";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  const identities = await prisma.externalIdentity.findMany({
    where: { userId: user.id },
    select: { provider: true, externalId: true, createdAt: true },
  });

  return ok({
    identities: identities.map((identity) => ({
      provider: identity.provider,
      bound: true,
      boundAt: identity.createdAt,
    })),
    wecomBound: identities.some((identity) => identity.provider === "wecom"),
    ldapBound: identities.some((identity) => identity.provider === "ldap"),
  });
});
