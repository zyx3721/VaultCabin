import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { restoreFile, restoreFolder } from "@/server/services/trash";

const schema = z.object({
  type: z.enum(["file", "folder"]),
  id: z.string().min(1),
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());

  if (input.type === "file") {
    await restoreFile(user.id, input.id);
  } else {
    await restoreFolder(user.id, input.id);
  }

  return ok({ success: true });
});