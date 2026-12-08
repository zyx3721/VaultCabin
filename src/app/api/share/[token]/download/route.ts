import { Readable } from "node:stream";
import { buildFileResponse, contentDisposition, previewContentType } from "@/server/http/download";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import {
  assertShareAccess,
  getShareOrThrow,
  getSharedFileForDownload,
  getSharedFolderScope,
  recordShareDownload,
} from "@/server/services/shares";
import { collectZipEntries } from "@/server/services/files";
import { createZipStream } from "@/server/services/zip";
import { blobStat } from "@/server/storage/local";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ token: string }> }) => {
    const { token } = await context.params;
    const url = new URL(request.url);
    const accessToken = url.searchParams.get("accessToken");
    const fileId = url.searchParams.get("fileId");
    const inline = url.searchParams.get("inline") === "1";

    const share = await getShareOrThrow(token);
    await assertShareAccess(share, accessToken);

    // 文件夹分享且未指定单个文件时，整体打包下载。
    if (!share.fileId && !fileId) {
      if (!share.folderId) throw Errors.notFound("分享目标不存在");

      const zipScope = await getSharedFolderScope(share.folderId);
      const entries = await collectZipEntries(zipScope, [], [share.folderId]);
      if (entries.length === 0) throw Errors.notFound("文件夹为空，没有可下载的文件");

      const folderName = share.folder?.name ?? "VaultCabin";
      const archive = createZipStream(entries);
      await recordShareDownload(share, share.folderId, `${folderName}.zip`);

      return new Response(Readable.toWeb(archive as unknown as Readable) as ReadableStream, {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": contentDisposition(`${folderName}.zip`, false),
          "Cache-Control": "no-store",
        },
      });
    }

    const file = await getSharedFileForDownload(share, fileId);
    const stat = await blobStat(file.blob.storageKey);
    const preview = inline
      ? previewContentType(file.mimeType, file.name)
      : { inline: false, contentType: file.mimeType };

    const response = await buildFileResponse({
      storageKey: file.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: preview.contentType,
      filename: file.name,
      inline: preview.inline,
      cacheControl: "private, max-age=300",
    });

    // 限次分享下内联预览与分段请求也计入次数，避免绕过下载上限；
    // 未限次分享不记录预览，也不把视频分段请求重复计数。
    const shouldCount = share.maxDownloads
      ? true
      : !inline && !request.headers.get("range");
    if (shouldCount && (response.status === 200 || response.status === 206)) {
      await recordShareDownload(share, file.id, file.name);
    }

    return response;
  },
);
