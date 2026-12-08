import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { searchSpaceMemberCandidates } from "@/server/services/spaces";

const schema = z.object({
  query: z.string().trim().min(1, "请输入邮箱或姓名").max(64, "搜索内容过长"),
});

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const { query } = schema.parse({
      query: new URL(request.url).searchParams.get("query") ?? "",
    });
    return ok({ users: await searchSpaceMemberCandidates(user.id, id, query) });
  },
);