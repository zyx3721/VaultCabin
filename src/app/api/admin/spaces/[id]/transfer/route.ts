import { z } from "zod";
import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { transferSpace } from "@/server/services/admin-spaces";

const schema = z.object({
  userId: z.string().min(1, "请选择目标用户"),
});

export const POST = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    return ok(await transferSpace(admin.id, id, input.userId));
  },
);