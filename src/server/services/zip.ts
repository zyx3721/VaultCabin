import { ZipArchive } from "archiver";
import { createBlobReadStream } from "@/server/storage/local";
import type { ZipEntry } from "./files";

/**
 * 流式 ZIP：逐个追加 Blob 读流，避免把全部文件读入内存。
 * 条目数量由 collectZipEntries 限制，防止超大目录拖垮进程。
 */
export function createZipStream(entries: ZipEntry[]) {
  const archive = new ZipArchive({ zlib: { level: 6 } });

  archive.on("error", (error: Error) => {
    console.error("[zip] 打包失败", error);
  });

  for (const entry of entries) {
    archive.append(createBlobReadStream(entry.storageKey), { name: entry.path });
  }

  void archive.finalize();
  return archive;
}