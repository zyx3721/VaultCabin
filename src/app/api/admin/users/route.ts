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

export const GET = apiRoute(async () => {
  await requireAdmin();
  return ok({ users: await listUsers() });
});

export const POST = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const input = createSchema.parse(await request.json());
  const user = await createUser(admin.id, input);
  return ok(user, { status: 201 });
});