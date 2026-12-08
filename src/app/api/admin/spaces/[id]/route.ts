import { z } from "zod";
import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { updateSpaceQuota } from "@/server/services/admin-spaces";
import { deleteSpace } from "@/server/services/spaces";

const schema = z.object({
  quotaBytes: z.number().positive("空间配额必须大于 0"),
});

export const PATCH = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    return ok(await updateSpaceQuota(admin.id, id, input.quotaBytes));
  },
);

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const admin = await requireAdmin();
    const { id } = await context.params;
    return ok(await deleteSpace(admin.id, id, { allowAdmin: true }));
  },
);
