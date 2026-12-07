import { apiRoute, ok } from "@/server/http/response";
import { assertShareAccess, getShareOrThrow, listSharedFolder } from "@/server/services/shares";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ token: string }> }) => {
    const { token } = await context.params;
    const url = new URL(request.url);
    const accessToken = url.searchParams.get("accessToken");
    // 空字符串必须归一为 null，否则会被当成“某个文件夹 ID”查询导致空目录。
    const folderId = url.searchParams.get("folderId") || null;

    const share = await getShareOrThrow(token);
    await assertShareAccess(share, accessToken);

    if (share.fileId) {
      return ok({
        folderId: null,
        items: [
          {
            kind: "file" as const,
            id: share.fileId,
            name: share.file?.name ?? "",
            size: share.file?.size ?? null,
            mimeType: share.file?.mimeType ?? null,
          },
        ],
      });
    }

    if (!share.folderId) return ok({ folderId: null, items: [] });

    const result = await listSharedFolder(share.ownerId, share.folderId, folderId);
    return ok(result);
  },
);