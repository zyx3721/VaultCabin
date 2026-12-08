import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { buildFileResponse } from "@/server/http/download";
import { apiRoute } from "@/server/http/response";
import { getFileVersionForDownload } from "@/server/services/versions";
import { blobStat } from "@/server/storage/local";

function versionedName(name: string, version: number): string {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return `${name}.v${version}`;
  return `${name.slice(0, dot)}.v${version}${name.slice(dot)}`;
}

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string; versionId: string }> }) => {
    const user = await requireUser();
    const { id, versionId } = await context.params;
    const { file, version } = await getFileVersionForDownload(user.id, id, versionId);
    const stat = await blobStat(version.blob.storageKey);

    await audit({
      userId: user.id,
      action: "file.version.download",
      resourceType: "file",
      resourceId: file.id,
      metadata: { versionId: version.id, version: version.version, size: version.size },
    });

    return buildFileResponse({
      storageKey: version.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: file.mimeType,
      filename: versionedName(file.name, version.version),
      inline: false,
      cacheControl: "private, max-age=300",
    });
  },
);
