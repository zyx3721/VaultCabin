import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { addSpaceMember, listSpaceMembers } from "@/server/services/spaces";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("请输入有效的邮箱"),
  role: z.enum(["admin", "editor", "viewer"]).default("viewer"),
});

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
    return ok(await listSpaceMembers(user.id, id, { page, pageSize }));
  },
);

export const POST = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    return ok(await addSpaceMember(user.id, id, input.email, input.role), { status: 201 });
  },
);