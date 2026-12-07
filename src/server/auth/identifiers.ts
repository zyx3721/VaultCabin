const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}

/** 从邮箱前缀生成一个合法的用户名，用于旧账号迁移和快捷创建。 */
export function deriveUsername(email: string): string {
  const local = email.split("@")[0]?.toLowerCase() ?? "user";
  let candidate = local
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 32);

  if (candidate.length < 3) candidate = `${candidate || "user"}-user`;
  return candidate.slice(0, 32);
}
