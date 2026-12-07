import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import {
  removeSpaceMember,
  updateSpaceMemberRole,
} from "@/server/services/spaces";

const schema = z.object({
  role: z.enum(["admin", "editor", "viewer"]),
});

export const PATCH = apiRoute(
  async (
    request: Request,
    context: { params: Promise<{ id: string; memberId: string }> },
  ) => {
    const user = await requireUser();
    const { id, memberId } = await context.params;
    const input = schema.parse(await request.json());
    return ok(await updateSpaceMemberRole(user.id, id, memberId, input.role));
  },
);

export const DELETE = apiRoute(
  async (
    _request: Request,
    context: { params: Promise<{ id: string; memberId: string }> },
  ) => {
    const user = await requireUser();
    const { id, memberId } = await context.params;
    await removeSpaceMember(user.id, id, memberId);
    return ok({ success: true });
  },
);