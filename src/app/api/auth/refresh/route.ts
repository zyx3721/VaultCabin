import { renewSessionCookie } from "@/server/auth/session";
import { Errors } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";

export const POST = apiRoute(async () => {
  const renewed = await renewSessionCookie();
  if (!renewed) throw Errors.unauthenticated();
  return ok({ renewed: true });
});
