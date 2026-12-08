"use client";

import { createSHA256 } from "hash-wasm";
import { api } from "./api";
import type { UploadInitResponse } from "./types";

export const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024;
const HASH_CHUNK_SIZE = 8 * 1024 * 1024;
const UPLOAD_CONCURRENCY = 3;

/** 流式计算文件 SHA-256，避免大文件一次性读入内存。 */
export async function computeSha256(
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<string> {
  const hasher = await createSHA256();
  hasher.init();

  if (file.size === 0) {
    return hasher.digest("hex");
  }

  let offset = 0;
  while (offset < file.size) {
    const end = Math.min(offset + HASH_CHUNK_SIZE, file.size);
    const buffer = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    hasher.update(buffer);
    offset = end;
    onProgress?.(offset / file.size);
  }

  return hasher.digest("hex");
}

export type UploadProgressEvent = { uploadedBytes: number; speed: number };

export type UploadFileParams = {
  file: File;
  folderId: string | null;
  sha256?: string;
  replaceFileId?: string | null;
  spaceId?: string | null;
  signal: AbortSignal;
  onHashProgress?: (ratio: number) => void;
  onHashComplete?: (sha256: string) => void;
  onInit?: (init: UploadInitResponse) => void;
  onProgress?: (event: UploadProgressEvent) => void;
};

export type UploadFileResult = {
  fileId: string;
  name: string;
  instant: boolean;
  sha256: string;
};

/**
 * 分片上传：哈希 → 初始化（秒传命中直接返回）→ 并发补传缺失分片 → 合并。
 * 中断后重新调用时会复用服务端未完成会话，只补传缺失分片。
 */
export async function uploadFile(params: UploadFileParams): Promise<UploadFileResult> {
  const { file, folderId, signal } = params;
  const sha256 = params.sha256 ?? (await computeSha256(file, params.onHashProgress));
  if (!params.sha256) params.onHashComplete?.(sha256);

  if (signal.aborted) throw new DOMException("上传已取消", "AbortError");

  const chunkSize = DEFAULT_CHUNK_SIZE;
  const init = await api.post<UploadInitResponse>("/api/uploads/init", {
    name: file.name,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
    sha256,
    chunkSize,
    folderId,
    replaceFileId: params.replaceFileId ?? null,
    spaceId: params.spaceId ?? null,
  });
  params.onInit?.(init);

  if (init.instant && init.fileId) {
    return { fileId: init.fileId, name: init.name, instant: true, sha256 };
  }

  if (!init.uploadId) throw new Error("上传会话初始化失败");

  const uploadId = init.uploadId;
  const totalChunks = init.totalChunks;
  const received = new Set(init.receivedChunks);
  const chunkSizes = Array.from({ length: totalChunks }, (_, index) =>
    index === totalChunks - 1 ? file.size - chunkSize * (totalChunks - 1) : chunkSize,
  );

  let uploadedBytes = init.receivedChunks.reduce(
    (sum, index) => sum + (chunkSizes[index] ?? 0),
    0,
  );
  params.onProgress?.({ uploadedBytes, speed: 0 });

  const pending: number[] = [];
  for (let index = 0; index < totalChunks; index += 1) {
    if (!received.has(index)) pending.push(index);
  }

  const startedAt = Date.now();
  const baseline = uploadedBytes;

  await runPool(pending, UPLOAD_CONCURRENCY, async (index) => {
    if (signal.aborted) throw new DOMException("上传已取消", "AbortError");

    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, file.size);
    const response = await fetch(`/api/uploads/${uploadId}/chunks/${index}`, {
      method: "PUT",
      body: file.slice(start, end),
      signal,
      credentials: "same-origin",
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error?.message ?? "分片上传失败");
    }

    uploadedBytes += chunkSizes[index] ?? 0;
    const elapsed = Math.max(0.5, (Date.now() - startedAt) / 1000);
    params.onProgress?.({
      uploadedBytes,
      speed: (uploadedBytes - baseline) / elapsed,
    });
  });

  if (signal.aborted) throw new DOMException("上传已取消", "AbortError");

  const completed = await api.post<{ fileId: string; name: string }>(
    `/api/uploads/${uploadId}/complete`,
  );

  return { ...completed, instant: false, sha256 };
}

async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      for (;;) {
        const index = cursor;
        cursor += 1;
        if (index >= items.length) return;
        await worker(items[index]);
      }
    },
  );
  await Promise.all(workers);
}