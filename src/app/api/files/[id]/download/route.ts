import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { buildFileResponse } from "@/server/http/download";
import { apiRoute } from "@/server/http/response";
import { getFileForDownload, touchFileAccess } from "@/server/services/files";
import { blobStat } from "@/server/storage/local";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;

    const file = await getFileForDownload(user.id, id);
    const stat = await blobStat(file.blob.storageKey);

    const response = await buildFileResponse({
      storageKey: file.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: file.mimeType,
      filename: file.name,
      inline: false,
    });

    await touchFileAccess(user.id, file.id);

    await audit({
      userId: user.id,
      action: "file.download",
      resourceType: "file",
      resourceId: file.id,
      metadata: { name: file.name, size: file.size },
    });

    return response;
  },
);