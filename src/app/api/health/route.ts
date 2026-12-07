import { prisma } from "@/server/db/client";
import { apiRoute, ok } from "@/server/http/response";
import { ensureStorage } from "@/server/storage/local";

export const GET = apiRoute(async () => {
  await prisma.$queryRaw`SELECT 1`;
  await ensureStorage();
  return ok({ status: "ok", time: new Date().toISOString() });
});