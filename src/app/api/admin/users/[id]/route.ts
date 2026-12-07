import { z } from "zod";
import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteUser, updateUser } from "@/server/services/users";

const updateSchema = z.object({
  email: z.string().trim().toLowerCase().email("请输入有效的邮箱").optional(),
  name: z.string().trim().min(1).max(64).optional(),
  quotaBytes: z.number().int().min(0).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  role: z.enum(["admin", "user"]).optional(),
  password: z.string().min(8, "密码至少 8 位").max(128).optional(),
});

export const PATCH = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const input = updateSchema.parse(await request.json());
    return ok(await updateUser(admin.id, id, input));
  },
);

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const admin = await requireAdmin();
    const { id } = await context.params;
    await deleteUser(admin.id, id);
    return ok({ success: true });
  },
);