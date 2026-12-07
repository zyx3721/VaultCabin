import bcrypt from "bcryptjs";

const BCRYPT_COST = 10;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** 生成 4 位提取码，去除易混淆字符（0/O、1/I/L）。 */
export function generateShareCode(length = 4): string {
  const alphabet = "23456789abcdefghjkmnpqrstuvwxyz";
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}