import { fileExtension, isNativeImageFile } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { buildFileResponse } from "@/server/http/download";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import { getFileForDownload } from "@/server/services/files";
import { blobStat } from "@/server/storage/local";

const MAX_NATIVE_IMAGE_BYTES = 2 * 1024 * 1024;

/**
 * BMP/ICO/CUR 缩略图源：sharp 不支持解码，交由浏览器原生渲染。
 * 仅允许这三种格式，避免把其他可执行内容内联到页面同源。
 */
export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const file = await getFileForDownload(user.id, id);

    if (!isNativeImageFile(file.name, file.mimeType)) {
      throw Errors.notFound("该文件不是 BMP/ICO 图片");
    }

    const stat = await blobStat(file.blob.storageKey);
    if (stat.size > MAX_NATIVE_IMAGE_BYTES) {
      throw Errors.tooLarge("图片过大，无法生成缩略图");
    }

    const mime = file.mimeType.split(";")[0].trim().toLowerCase();
    const contentType =
      mime === "image/bmp" || mime === "image/x-ms-bmp" || fileExtension(file.name) === "bmp"
        ? "image/bmp"
        : "image/x-icon";

    return buildFileResponse({
      storageKey: file.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: contentType,
      filename: file.name,
      inline: true,
      cacheControl: "private, max-age=86400",
    });
  },
);
