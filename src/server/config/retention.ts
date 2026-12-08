function readInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    console.warn(`[config] ${name} 不是有效数字，使用默认值 ${fallback}`);
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export const TRASH_RETENTION_DAYS = readInt("TRASH_RETENTION_DAYS", 30, 1, 365);
export const MAX_FILE_VERSIONS = readInt("MAX_FILE_VERSIONS", 20, 1, 100);
