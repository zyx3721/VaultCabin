import { requireUser } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { apiRoute, ok } from "@/server/http/response";
import { getAccessibleFile } from "@/server/services/files";
import {
  buildOnlyOfficeConfig,
  isOnlyOfficeEnabled,
  isOnlyOfficeFile,
  type OnlyOfficeMode,
} from "@/server/onlyoffice";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const url = new URL(request.url);
    const mode: OnlyOfficeMode = url.searchParams.get("mode") === "edit" ? "edit" : "view";

    const file = await getAccessibleFile(user.id, id, mode === "edit" ? "write" : "read");
    if (!isOnlyOfficeEnabled() || !isOnlyOfficeFile(file.name)) {
      return ok({ enabled: false });
    }

    const result = await buildOnlyOfficeConfig({ user, file, mode });
    await audit({
      userId: user.id,
      action: "file.office.open",
      resourceType: "file",
      resourceId: file.id,
      metadata: { name: file.name, mode },
    });
    return ok({ enabled: true, ...result });
  },
);
