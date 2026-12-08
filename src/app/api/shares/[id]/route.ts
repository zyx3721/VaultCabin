import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteShare, updateShare } from "@/server/services/shares";

const updateSchema = z
  .object({
    expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
    maxDownloads: z.number().int().min(1).max(10000).nullable().optional(),
    resetDownloadCount: z.boolean().optional(),
    regeneratePassword: z.boolean().optional(),
    password: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{4,16}$/, "提取码需为 4-16 位字母或数字")
      .optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: "没有需要更新的内容",
  });

export const PATCH = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const input = updateSchema.parse(await request.json());
    return ok(await updateShare(user.id, id, input));
  },
);

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    await deleteShare(user.id, id, { allowAdmin: user.role === "admin" });
    return ok({ success: true });
  },
);