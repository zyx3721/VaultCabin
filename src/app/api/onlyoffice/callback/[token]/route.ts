import { NextResponse } from "next/server";
import { Errors } from "@/server/http/errors";
import { verifyOnlyOfficeToken } from "@/server/onlyoffice";
import { MAX_OFFICE_EDIT_BYTES, saveFileBuffer } from "@/server/services/file-content";

type CallbackBody = {
  status?: number;
  url?: string;
  key?: string;
  users?: string[];
};

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const payload = await verifyOnlyOfficeToken(token, "onlyoffice-callback");
  if (!payload || typeof payload.fileId !== "string" || typeof payload.userId !== "string") {
    return NextResponse.json({ error: 1 }, { status: 403 });
  }

  let body: CallbackBody;
  try {
    body = (await request.json()) as CallbackBody;
  } catch {
    return NextResponse.json({ error: 1 }, { status: 400 });
  }

  // 4 = 文档关闭且没有修改；无需保存。
  if (body.status !== 2 && body.status !== 6) {
    return NextResponse.json({ error: 0 });
  }

  if (!body.url) return NextResponse.json({ error: 1 }, { status: 400 });

  try {
    const publicBase = process.env.ONLYOFFICE_URL;
    if (!publicBase) throw new Error("ONLYOFFICE_URL 未配置");
    const target = new URL(body.url);
    const base = new URL(publicBase);
    // 回调 URL 可能使用容器内部主机名，统一改为宿主机可访问的 Document Server 地址。
    target.protocol = base.protocol;
    target.host = base.host;

    const response = await fetch(target, {
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`OnlyOffice 文件下载失败：${response.status}`);

    const contentLength = Number(response.headers.get("content-length") ?? 0);
    if (contentLength > MAX_OFFICE_EDIT_BYTES) {
      throw Errors.tooLarge("OnlyOffice 回写文件超过 200 MB");
    }

    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > MAX_OFFICE_EDIT_BYTES) {
      throw Errors.tooLarge("OnlyOffice 回写文件超过 200 MB");
    }

    await saveFileBuffer({
      userId: payload.userId,
      fileId: payload.fileId,
      data,
      maxBytes: MAX_OFFICE_EDIT_BYTES,
      auditAction: "file.office.save",
    });

    return NextResponse.json({ error: 0 });
  } catch (error) {
    console.error("[onlyoffice] 回写文件失败", error);
    return NextResponse.json({ error: 1 }, { status: 500 });
  }
}
