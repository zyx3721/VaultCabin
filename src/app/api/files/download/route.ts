import { Readable } from "node:stream";
import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { contentDisposition } from "@/server/http/download";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import { collectZipEntries } from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";
import { createZipStream } from "@/server/services/zip";

function parseIds(value: string | null, limit: number): string[] {
  return (value ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, limit);
}

/** 批量下载：文件与文件夹统一打包为 ZIP。 */
export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const fileIds = parseIds(url.searchParams.get("fileIds"), 500);
  const folderIds = parseIds(url.searchParams.get("folderIds"), 100);

  if (fileIds.length === 0 && folderIds.length === 0) {
    throw Errors.invalid("请选择要下载的文件");
  }

  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  const entries = await collectZipEntries(scope, fileIds, folderIds);
  if (entries.length === 0) throw Errors.notFound("没有可下载的文件");

  await audit({
    userId: user.id,
    action: "file.bulk_download",
    resourceType: "file",
    metadata: {
      fileIds: fileIds.length,
      folderIds: folderIds.length,
      entries: entries.length,
      size: entries.reduce((total, entry) => total + entry.size, 0),
      spaceId: scope.spaceId,
    },
  });

  const archive = createZipStream(entries);
  const headers = new Headers({
    "Content-Type": "application/zip",
    "Content-Disposition": contentDisposition(`VaultCabin-${Date.now()}.zip`, false),
    "Cache-Control": "no-store",
  });

  return new Response(Readable.toWeb(archive as unknown as Readable) as ReadableStream, {
    headers,
  });
});