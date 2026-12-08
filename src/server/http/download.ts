import { fileExtension, isNativeImageFile, isSvgFile } from "@/lib/format";
import { openBlobStream } from "@/server/storage/local";

type RangeResult = { start: number; end: number } | "invalid" | null;

export function parseRange(rangeHeader: string | null, size: number): RangeResult {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return "invalid";

  const [, startRaw, endRaw] = match;
  let start: number;
  let end: number;

  if (startRaw === "" && endRaw !== "") {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else if (startRaw !== "" && endRaw === "") {
    start = Number(startRaw);
    end = size - 1;
  } else if (startRaw !== "" && endRaw !== "") {
    start = Number(startRaw);
    end = Math.min(Number(endRaw), size - 1);
  } else {
    return "invalid";
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return "invalid";
  }
  return { start, end };
}

export function contentDisposition(filename: string, inline: boolean): string {
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`;
}

/**
 * 构建支持 Range 的文件响应。
 * 未知类型一律以 attachment + octet-stream 返回，避免浏览器内联执行。
 */
export async function buildFileResponse(input: {
  storageKey: string;
  size: number;
  rangeHeader: string | null;
  mimeType: string;
  filename: string;
  inline: boolean;
  cacheControl?: string;
}): Promise<Response> {
  const headers = new Headers({
    "Content-Type": input.mimeType || "application/octet-stream",
    "Content-Disposition": contentDisposition(input.filename, input.inline),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": input.cacheControl ?? "private, max-age=0, must-revalidate",
  });

  const range = parseRange(input.rangeHeader, input.size);

  if (range === "invalid") {
    headers.set("Content-Range", `bytes */${input.size}`);
    return new Response(null, { status: 416, headers });
  }

  if (range) {
    headers.set("Content-Length", String(range.end - range.start + 1));
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${input.size}`);
    return new Response(openBlobStream(input.storageKey, range.start, range.end), {
      status: 206,
      headers,
    });
  }

  headers.set("Content-Length", String(input.size));
  return new Response(openBlobStream(input.storageKey), { status: 200, headers });
}

/** 预览内容类型白名单：拒绝 SVG 等可执行内容内联渲染。 */
export function previewContentType(
  mimeType: string,
  name = "",
): { inline: boolean; contentType: string } {
  const mime = mimeType.split(";")[0].trim().toLowerCase();

  if (isSvgFile(name, mimeType)) {
    return { inline: false, contentType: "application/octet-stream" };
  }
  if (isNativeImageFile(name, mimeType)) {
    const ext = fileExtension(name);
    return {
      inline: true,
      contentType:
        ext === "bmp" || mime === "image/bmp" || mime === "image/x-ms-bmp"
          ? "image/bmp"
          : "image/x-icon",
    };
  }
  if (
    mime.startsWith("image/") ||
    mime.startsWith("video/") ||
    mime.startsWith("audio/") ||
    mime === "application/pdf"
  ) {
    return { inline: true, contentType: mime };
  }
  if (mime.startsWith("text/") || mime === "application/json") {
    return { inline: true, contentType: "text/plain; charset=utf-8" };
  }
  return { inline: false, contentType: "application/octet-stream" };
}
