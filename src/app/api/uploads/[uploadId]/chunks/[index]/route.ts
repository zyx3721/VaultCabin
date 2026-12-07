import { requireUser } from "@/server/auth/session";
import { Errors } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";
import { receiveChunk } from "@/server/services/uploads";

const MAX_CHUNK_BYTES = 64 * 1024 * 1024;

export const PUT = apiRoute(
  async (
    request: Request,
    context: { params: Promise<{ uploadId: string; index: string }> },
  ) => {
    const user = await requireUser();
    const { uploadId, index } = await context.params;

    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > MAX_CHUNK_BYTES) {
      throw Errors.tooLarge("分片过大");
    }

    const buffer = Buffer.from(await request.arrayBuffer());
    if (buffer.length === 0) throw Errors.invalid("分片内容为空");
    if (buffer.length > MAX_CHUNK_BYTES) throw Errors.tooLarge("分片过大");

    const result = await receiveChunk(user.id, uploadId, Number(index), buffer);
    return ok(result);
  },
);