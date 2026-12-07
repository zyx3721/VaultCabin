import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { softDeleteFolder, updateFolder } from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";

const patchSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  parentId: z.string().nullable().optional(),
});

export const PATCH = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const url = new URL(request.url);
    const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
    const input = patchSchema.parse(await request.json());
    return ok(await updateFolder(scope, id, input));
  },
);

export const DELETE = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const url = new URL(request.url);
    const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
    await softDeleteFolder(scope, id);
    return ok({ success: true });
  },
);