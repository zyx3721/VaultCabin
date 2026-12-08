import { Readable } from "node:stream";
import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { contentDisposition } from "@/server/http/download";
import { Errors } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";
import { collectZipEntries, getAccessibleFolder } from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";
import { createZipStream } from "@/server/services/zip";

/** 文件夹整体下载：递归打包为 ZIP。 */
export const GET = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const folder = await getAccessibleFolder(user.id, id, "read");
    const scope = await resolveScope(user.id, folder.spaceId);

    const entries = await collectZipEntries(scope, [], [folder.id]);
    if (entries.length === 0) throw Errors.notFound("文件夹为空，没有可下载的文件");

    await audit({
      userId: user.id,
      action: "folder.download",
      resourceType: "folder",
      resourceId: folder.id,
      metadata: {
        name: folder.name,
        entries: entries.length,
        size: entries.reduce((total, entry) => total + entry.size, 0),
        spaceId: scope.spaceId,
      },
    });

    const archive = createZipStream(entries);
    const headers = new Headers({
      "Content-Type": "application/zip",
      "Content-Disposition": contentDisposition(`${folder.name}.zip`, false),
      "Cache-Control": "no-store",
    });

    return new Response(Readable.toWeb(archive as unknown as Readable) as ReadableStream, {
      headers,
    });
  },
);