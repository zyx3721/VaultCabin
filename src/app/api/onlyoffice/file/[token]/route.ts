import { prisma } from "@/server/db/client";
import { buildFileResponse } from "@/server/http/download";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import { verifyOnlyOfficeToken } from "@/server/onlyoffice";
import { blobStat } from "@/server/storage/local";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ token: string }> }) => {
    const { token } = await context.params;
    const payload = await verifyOnlyOfficeToken(token, "onlyoffice-download");
    if (!payload || typeof payload.fileId !== "string") {
      throw Errors.forbidden("OnlyOffice 下载令牌无效");
    }

    const file = await prisma.file.findFirst({
      where: { id: payload.fileId, deletedAt: null },
      include: { blob: true },
    });
    if (!file) throw Errors.notFound("文件不存在");

    const stat = await blobStat(file.blob.storageKey);
    return buildFileResponse({
      storageKey: file.blob.storageKey,
      size: stat.size,
      rangeHeader: request.headers.get("range"),
      mimeType: file.mimeType,
      filename: file.name,
      inline: true,
      cacheControl: "private, no-store",
    });
  },
);
