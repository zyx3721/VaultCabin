import { z } from "zod";
import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { createAdminSpace, listAdminSpaces } from "@/server/services/admin-spaces";

const createSchema = z.object({
  name: z.string().trim().min(1, "请输入空间名称").max(60, "空间名称不能超过 60 个字符"),
  ownerId: z.string().min(1, "请选择空间拥有者"),
  quotaBytes: z.number().positive("空间配额必须大于 0"),
});

export const GET = apiRoute(async (request: Request) => {
  await requireAdmin();
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  const query = url.searchParams.get("q")?.trim() || undefined;
  return ok(await listAdminSpaces({ page, pageSize, query }));
});

export const POST = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const input = createSchema.parse(await request.json());
  return ok(await createAdminSpace(admin.id, input), { status: 201 });
});
