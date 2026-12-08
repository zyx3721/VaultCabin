import { isSvgFile } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { buildFileResponse } from "@/server/http/download";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import { getFileForDownload } from "@/server/services/files";
import { blobStat } from "@/server/storage/local";

const MAX_SVG_SOURCE_BYTES = 2 * 1024 * 1024;

/**
 * SVG 缩略图源：只返回原始文本，不做审计与最近访问记录。
 * 客户端读取后经 DOMPurify 清理，再以 Blob URL 交给 <img> 渲染。
 */
export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const file = await getFileForDownload(user.id, id);

    if (!isSvgFile(file.name, file.mimeType)) {
      throw Errors.notFound("该文件不是 SVG");
    }

    const stat = await blobStat(file.blob.storageKey);
    if (stat.size > MAX_SVG_SOURCE_BYTES) {
      throw Errors.tooLarge("SVG 文件过大");
    }

    return buildFileResponse({
      storageKey: file.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: "application/octet-stream",
      filename: file.name,
      inline: false,
      cacheControl: "private, max-age=86400",
    });
  },
);
