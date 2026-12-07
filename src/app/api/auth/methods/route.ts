import { getPublicAuthMethods } from "@/server/services/auth-config";
import { apiRoute, ok } from "@/server/http/response";

export const GET = apiRoute(async () => {
  return ok(await getPublicAuthMethods());
});
