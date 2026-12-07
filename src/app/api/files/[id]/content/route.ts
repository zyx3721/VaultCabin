import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import {
  getEditableFileContent,
  saveFileContent,
} from "@/server/services/file-content";

const saveSchema = z.object({
  content: z.string().max(6 * 1024 * 1024, "文件内容过大"),
  expectedVersion: z.number().int().positive(),
});

export const GET = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    return ok(await getEditableFileContent(user.id, id));
  },
);

export const PUT = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const input = saveSchema.parse(await request.json());
    return ok(
      await saveFileContent({
        userId: user.id,
        fileId: id,
        content: input.content,
        expectedVersion: input.expectedVersion,
      }),
    );
  },
);
