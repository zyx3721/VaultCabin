import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import sharp from "sharp";
import { fileKind, isNativeImageFile, isSvgFile } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import { getFileForDownload } from "@/server/services/files";
import {
  blobStat,
  createBlobReadStream,
  ensureThumbnailDir,
  thumbnailAbsolutePath,
} from "@/server/storage/local";

const THUMBNAIL_SIZE = 320;
const MAX_SOURCE_BYTES = 50 * 1024 * 1024;

/** 图片缩略图：首次请求生成并缓存为 webp。 */
export const GET = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;

    const file = await getFileForDownload(user.id, id);
    if (
      fileKind(file.name, file.mimeType) !== "image" ||
      isSvgFile(file.name, file.mimeType) ||
      isNativeImageFile(file.name, file.mimeType)
    ) {
      throw Errors.notFound("该文件没有可用缩略图");
    }

    const thumbnailPath = thumbnailAbsolutePath(file.blob.sha256);
    let size: number;

    try {
      size = (await stat(thumbnailPath)).size;
    } catch {
      try {
        const source = await blobStat(file.blob.storageKey);
        if (source.size > MAX_SOURCE_BYTES) {
          throw Errors.notFound("图片过大，无法生成缩略图");
        }

        const chunks: Buffer[] = [];
        for await (const chunk of createBlobReadStream(file.blob.storageKey)) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
        }

        await ensureThumbnailDir();
        await sharp(Buffer.concat(chunks))
          .rotate()
          .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, {
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 78 })
          .toFile(thumbnailPath);
        size = (await stat(thumbnailPath)).size;
      } catch (error) {
        if (error instanceof Error && error.name === "AppError") throw error;
        console.error("[thumbnail] 生成失败", error);
        throw Errors.notFound("缩略图生成失败");
      }
    }

    return new Response(Readable.toWeb(createReadStream(thumbnailPath)) as ReadableStream, {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(size),
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
);
