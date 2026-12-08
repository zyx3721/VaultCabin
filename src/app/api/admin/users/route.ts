import { z } from "zod";
import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { createUser, listUsers } from "@/server/services/users";

const GB = 1024 * 1024 * 1024;

const createSchema = z.object({
  username: z.string().trim().max(32).optional(),
  email: z.string().trim().toLowerCase().email("请输入有效的邮箱"),
  name: z.string().trim().max(64).default(""),
  password: z.string().min(8, "密码至少 8 位").max(128),
  role: z.enum(["admin", "user"]).default("user"),
  quotaBytes: z.number().int().min(GB).max(1024 * GB).default(10 * GB),
});

export const GET = apiRoute(async (request: Request) => {
  await requireAdmin();
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  const query = url.searchParams.get("q")?.trim() || undefined;
  const role = url.searchParams.get("role") || undefined;
  const status = url.searchParams.get("status") || undefined;
  return ok(await listUsers({ page, pageSize, query, role, status }));
});

export const POST = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const input = createSchema.parse(await request.json());
  const user = await createUser(admin.id, input);
  return ok(user, { status: 201 });
});