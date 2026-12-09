// 登录会话空闲超时配置：SESSION_TTL_HOURS 控制 token 有效期，Cookie 保留期与客户端续期节奏由此派生。
function readHours(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;

  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    console.warn(`[config] ${name} 不是有效正数，使用默认值 ${fallback}`);
    return fallback;
  }

  const clamped = Math.min(max, Math.max(min, value));
  if (clamped < 1) {
    console.warn(`[config] ${name}=${clamped} 小于 1 小时，仅建议用于测试`);
  }
  return clamped;
}

export const SESSION_TTL_HOURS = readHours("SESSION_TTL_HOURS", 12, 0.01, 8760);
export const SESSION_TTL_SECONDS = Math.round(SESSION_TTL_HOURS * 3600);

// Cookie 仅用于携带 token，保留期长于 token 有效期，便于过期后识别“曾经登录过”并给出提示。
export const SESSION_COOKIE_MAX_AGE_SECONDS = Math.max(SESSION_TTL_SECONDS, 30 * 24 * 60 * 60);

export const SESSION_ACTIVITY_PING_MS = Math.max(
  1000,
  Math.min(5 * 60 * 1000, Math.floor((SESSION_TTL_SECONDS * 1000) / 4)),
);
