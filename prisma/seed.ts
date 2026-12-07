import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma";
import { resolveDatabaseUrl } from "../src/server/config/database-url";

const prisma = new PrismaClient({
  datasources: { db: { url: resolveDatabaseUrl() } },
});

const GB = 1024 * 1024 * 1024;

async function main() {
  const username = (process.env.SEED_ADMIN_USERNAME ?? "admin").trim().toLowerCase();
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@vaultcabin.local").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "Admin@123";
  const name = process.env.SEED_ADMIN_NAME?.trim() || "系统管理员";

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log("管理员已存在，跳过初始化。");
    return;
  }

  await prisma.user.create({
    data: {
      username,
      email,
      name,
      passwordHash: await bcrypt.hash(password, 10),
      role: "admin",
      quotaBytes: 100 * GB,
    },
  });

  console.log("Seed 完成：");
  console.log(`  管理员用户名：${username}`);
  console.log(`  管理员邮箱：${email}`);
  if (!process.env.SEED_ADMIN_PASSWORD) {
    console.log("  当前使用默认初始密码，请登录后立即修改，或通过 SEED_ADMIN_PASSWORD 指定。");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });