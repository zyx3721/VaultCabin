const UNIT_FACTORS = {
  k: 1024,
  m: 1024 ** 2,
  g: 1024 ** 3,
  t: 1024 ** 4,
} as const;

const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 ** 3;

/**
 * 解析上传上限配置。
 * 支持 10m / 10g / 120k / 1t，大小写不敏感，可带 b 后缀；无单位时默认按 MB。
 */
export function parseUploadLimit(value: string | undefined, fallback = DEFAULT_MAX_UPLOAD_BYTES): number {
  if (!value?.trim()) return fallback;

  const match = /^(\d+(?:\.\d+)?)\s*([kmgt])?b?$/i.exec(value.trim());
  if (!match) {
    console.warn(
      `[config] MAX_UPLOAD_SIZE 配置无效："${value}"，已回退为 5 GB。支持格式：10m、10g、120k、1t（无单位默认按 MB）`,
    );
    return fallback;
  }

  const unit = match[2]?.toLowerCase() as keyof typeof UNIT_FACTORS | undefined;
  const factor = unit ? UNIT_FACTORS[unit] : UNIT_FACTORS.m;
  const bytes = Math.floor(Number(match[1]) * factor);
  return bytes > 0 ? bytes : fallback;
}

export const MAX_UPLOAD_BYTES = parseUploadLimit(process.env.MAX_UPLOAD_SIZE);