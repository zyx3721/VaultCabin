import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { AppError } from "@/server/http/errors";

/**
 * 本地磁盘存储适配器。
 * 物理布局：blobs/<哈希前两位>/<完整哈希>，tmp/<uploadId>/<序号>.part。
 * 后续接入 MinIO/S3 时，实现相同的函数签名即可替换。
 */
const ROOT = path.resolve(process.env.STORAGE_ROOT ?? "storage");
const BLOBS_DIR = path.join(ROOT, "blobs");
const TMP_DIR = path.join(ROOT, "tmp");
const THUMBNAILS_DIR = path.join(ROOT, "thumbnails");

export async function ensureStorage(): Promise<void> {
  await mkdir(BLOBS_DIR, { recursive: true });
  await mkdir(TMP_DIR, { recursive: true });
  await mkdir(THUMBNAILS_DIR, { recursive: true });
}

export function createBlobReadStream(storageKey: string) {
  return createReadStream(resolvePath(storageKey));
}

export async function ensureThumbnailDir(): Promise<void> {
  await mkdir(THUMBNAILS_DIR, { recursive: true });
}

export function thumbnailAbsolutePath(sha256: string): string {
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new AppError("INVALID_HASH", "文件哈希格式不正确", 422);
  }
  return path.join(THUMBNAILS_DIR, `${sha256}.webp`);
}

export function blobStorageKey(sha256: string): string {
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new AppError("INVALID_HASH", "文件哈希格式不正确", 422);
  }
  return `${sha256.slice(0, 2)}/${sha256}`;
}

function resolvePath(key: string): string {
  const target = path.resolve(ROOT, key);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    throw new AppError("INVALID_PATH", "非法的存储路径", 400);
  }
  return target;
}

export async function writeChunk(uploadId: string, index: number, data: Buffer): Promise<void> {
  const dir = path.join(TMP_DIR, uploadId);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${index}.part`), data);
}

/** 按序合并分片，二次校验 SHA-256，原子落到 blob 目录。 */
export async function assembleChunks(
  uploadId: string,
  totalChunks: number,
  expectedSha256: string,
): Promise<{ storageKey: string; size: number }> {
  const chunkDir = path.join(TMP_DIR, uploadId);
  const mergedPath = path.join(TMP_DIR, `${uploadId}.merged`);
  const hash = createHash("sha256");
  const output = createWriteStream(mergedPath);

  try {
    for (let index = 0; index < totalChunks; index += 1) {
      const partPath = path.join(chunkDir, `${index}.part`);
      await new Promise<void>((resolve, reject) => {
        const input = createReadStream(partPath);
        input.on("data", (chunk) => {
          hash.update(chunk);
          if (!output.write(chunk)) {
            input.pause();
            output.once("drain", () => input.resume());
          }
        });
        input.on("end", () => resolve());
        input.on("error", reject);
      });
    }

    await new Promise<void>((resolve, reject) => {
      output.on("finish", () => resolve());
      output.on("error", reject);
      output.end();
    });
  } catch (error) {
    output.destroy();
    await rm(mergedPath, { force: true });
    throw error;
  }

  const actualSha = hash.digest("hex");
  if (actualSha !== expectedSha256) {
    await rm(mergedPath, { force: true });
    await rm(chunkDir, { recursive: true, force: true });
    throw new AppError("HASH_MISMATCH", "文件校验失败，请重新上传", 422);
  }

  const info = await stat(mergedPath);
  const storageKey = blobStorageKey(actualSha);
  const target = resolvePath(storageKey);
  await mkdir(path.dirname(target), { recursive: true });

  // 内容已存在且大小一致时无需覆盖，既省 IO 也避免并发下载出现短暂空窗。
  const existing = await stat(target).catch(() => null);
  if (existing && existing.size === info.size) {
    await rm(mergedPath, { force: true });
  } else {
    await rm(target, { force: true });
    await renameFile(mergedPath, target);
  }
  await rm(chunkDir, { recursive: true, force: true });

  return { storageKey, size: info.size };
}

async function renameFile(from: string, to: string): Promise<void> {
  const { rename } = await import("node:fs/promises");
  await rename(from, to);
}

/** 内容定址写入：同一哈希重复写入会覆盖为相同字节。 */
export async function writeBlobBuffer(
  sha256: string,
  data: Buffer,
): Promise<{ storageKey: string; size: number }> {
  const storageKey = blobStorageKey(sha256);
  const target = resolvePath(storageKey);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, data);
  await rm(target, { force: true });
  await renameFile(temp, target);
  const info = await stat(target);
  return { storageKey, size: info.size };
}

export async function readBlobBuffer(storageKey: string): Promise<Buffer> {
  return readFile(resolvePath(storageKey));
}

export function openBlobStream(
  storageKey: string,
  start?: number,
  end?: number,
): ReadableStream<Uint8Array> {
  const stream =
    start !== undefined
      ? createReadStream(resolvePath(storageKey), { start, end })
      : createReadStream(resolvePath(storageKey));
  return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
}

export async function blobStat(storageKey: string): Promise<{ size: number }> {
  const info = await stat(resolvePath(storageKey));
  return { size: info.size };
}

export async function deleteBlobFile(storageKey: string): Promise<void> {
  await rm(resolvePath(storageKey), { force: true });
}

export async function cleanupUpload(uploadId: string): Promise<void> {
  await rm(path.join(TMP_DIR, uploadId), { recursive: true, force: true });
  await rm(path.join(TMP_DIR, `${uploadId}.merged`), { force: true });
}