import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listFavorites, setFavorite } from "@/server/services/favorites";

const schema = z.object({
  fileId: z.string().nullable().optional(),
  folderId: z.string().nullable().optional(),
  favorite: z.boolean(),
});

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return ok({ items: await listFavorites(user.id) });
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  return ok(await setFavorite(user.id, input));
});