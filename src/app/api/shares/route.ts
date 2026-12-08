import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { createShare, listShares } from "@/server/services/shares";

const createSchema = z
  .object({
    fileId: z.string().nullable().optional(),
    folderId: z.string().nullable().optional(),
    password: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{4,16}$/, "提取码需为 4-16 位字母或数字")
      .nullable()
      .optional(),
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
    maxDownloads: z.number().int().min(1).max(10000).nullable().optional(),
  })
  .refine((value) => Boolean(value.fileId) !== Boolean(value.folderId), {
    message: "请选择要分享的文件或文件夹",
  });

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  return ok(await listShares(user.id, { page, pageSize }));
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = createSchema.parse(await request.json());
  const share = await createShare(user.id, input);
  return ok(share, { status: 201 });
});