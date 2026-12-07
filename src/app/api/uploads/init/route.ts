import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { resolveScope } from "@/server/services/spaces";
import { initUpload } from "@/server/services/uploads";

const schema = z.object({
  name: z.string().min(1, "文件名不能为空").max(255),
  size: z.number().int().nonnegative("文件大小不正确"),
  mimeType: z.string().max(255).default("application/octet-stream"),
  sha256: z.string().regex(/^[a-f0-9]{64}$/, "文件哈希格式不正确"),
  chunkSize: z
    .number()
    .int()
    .min(256 * 1024)
    .max(64 * 1024 * 1024)
    .default(5 * 1024 * 1024),
  folderId: z.string().nullable().optional(),
  replaceFileId: z.string().nullable().optional(),
  spaceId: z.string().nullable().optional(),
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  const scope = await resolveScope(user.id, input.spaceId ?? null);
  const result = await initUpload(scope, {
    ...input,
    folderId: input.folderId ?? null,
    replaceFileId: input.replaceFileId ?? null,
  });
  return ok(result);
});