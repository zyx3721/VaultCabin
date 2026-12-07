import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { batchCopy } from "@/server/services/copies";
import { batchDelete, batchMove } from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";

const schema = z.object({
  action: z.enum(["delete", "move", "copy"]),
  fileIds: z.array(z.string()).max(500).default([]),
  folderIds: z.array(z.string()).max(100).default([]),
  targetFolderId: z.string().nullable().optional(),
  spaceId: z.string().nullable().optional(),
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  const scope = await resolveScope(user.id, input.spaceId ?? null);

  if (input.action === "delete") {
    return ok(await batchDelete(scope, input.fileIds, input.folderIds));
  }
  if (input.action === "copy") {
    return ok(
      await batchCopy(scope, input.fileIds, input.folderIds, input.targetFolderId ?? null),
    );
  }

  return ok(
    await batchMove(scope, input.fileIds, input.folderIds, input.targetFolderId ?? null),
  );
});