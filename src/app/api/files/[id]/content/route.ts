import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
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
    const content = await getEditableFileContent(user.id, id);
    await audit({
      userId: user.id,
      action: "file.content.read",
      resourceType: "file",
      resourceId: id,
      metadata: { name: content.name, size: content.size },
    });
    return ok(content);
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
