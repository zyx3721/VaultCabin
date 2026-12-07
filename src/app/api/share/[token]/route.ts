import { audit } from "@/server/audit";
import { apiRoute, ok } from "@/server/http/response";
import { getShareOrThrow, shareSummary } from "@/server/services/shares";

export const GET = apiRoute(
  async (_request: Request, context: { params: Promise<{ token: string }> }) => {
    const { token } = await context.params;
    const share = await getShareOrThrow(token);

    await audit({
      action: "share.view",
      resourceType: "share",
      resourceId: share.id,
      metadata: { kind: share.fileId ? "file" : "folder" },
    });

    return ok(shareSummary(share));
  },
);