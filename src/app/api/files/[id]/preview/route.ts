import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { buildFileResponse, previewContentType } from "@/server/http/download";
import { apiRoute } from "@/server/http/response";
import { getFileForDownload, touchFileAccess } from "@/server/services/files";
import { blobStat } from "@/server/storage/local";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;

    const file = await getFileForDownload(user.id, id);
    const stat = await blobStat(file.blob.storageKey);
    const preview = previewContentType(file.mimeType, file.name);

    const response = await buildFileResponse({
      storageKey: file.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: preview.contentType,
      filename: file.name,
      inline: preview.inline,
    });

    await touchFileAccess(user.id, file.id);

    await audit({
      userId: user.id,
      action: "file.preview",
      resourceType: "file",
      resourceId: file.id,
      metadata: { name: file.name, mimeType: file.mimeType },
    });

    return response;
  },
);
