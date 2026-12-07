#!/usr/bin/env node
/**
 * 修正 Next standalone 输出，使其可以脱离构建目录独立运行。
 *
 * 1. Next 的文件追踪会裁剪 @swc/helpers、@next/env 等包，换目录后会缺文件；
 *    这里从项目 node_modules 复制完整包覆盖。
 * 2. pnpm 生成的是绝对符号链接，换机器解压后失效；这里改写为相对链接。
 *
 * 用法：node scripts/prepare-standalone.mjs <standalone 目录>
 */
import { cp, mkdir, readdir, readlink, rm, symlink, unlink } from "node:fs/promises";
import path from "node:path";

const REPAIR_PACKAGES = ["@swc/helpers", "@next/env"];

const targetArg = process.argv[2];
if (!targetArg) {
  console.error("用法：node scripts/prepare-standalone.mjs <standalone 目录>");
  process.exit(1);
}

const projectRoot = process.cwd();
const targetRoot = path.resolve(targetArg);
const projectPnpm = path.join(projectRoot, "node_modules", ".pnpm");
const targetPnpm = path.join(targetRoot, "node_modules", ".pnpm");

function packageDirName(pkg) {
  return pkg.startsWith("@") ? pkg.replace("/", "+") : pkg;
}

async function collectPackageDirs(root, pkg) {
  const needle = path.join("node_modules", pkg);
  const found = [];

  async function walk(dir) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isDirectory()) continue;

      const full = path.join(dir, entry.name);
      if (full.endsWith(needle)) {
        found.push(full);
        continue;
      }
      await walk(full);
    }
  }

  await walk(root);
  return found;
}

async function replacePackage(source, dest) {
  await rm(dest, { recursive: true, force: true });
  await cp(source, dest, { recursive: true, dereference: true });
}

async function repairPackages() {
  for (const pkg of REPAIR_PACKAGES) {
    const encoded = packageDirName(pkg);
    let pnpmEntries;
    try {
      pnpmEntries = await readdir(targetPnpm);
    } catch {
      // 没有 .pnpm（例如 hoisted 安装）时无需补包。
      continue;
    }

    const versions = pnpmEntries.filter((name) => name.startsWith(`${encoded}@`));
    if (versions.length === 0) continue;

    const defaultSource = path.join(projectPnpm, versions[0], "node_modules", pkg);

    for (const dest of await collectPackageDirs(targetRoot, pkg)) {
      const match = dest.match(/[\\/]\.pnpm[\\/]([^\\/]+)[\\/]node_modules/);
      const dirName = match?.[1];
      const source = dirName
        ? path.join(projectPnpm, dirName, "node_modules", pkg)
        : defaultSource;
      await replacePackage(source, dest);
    }

    const topLevel = path.join(targetRoot, "node_modules", pkg);
    await rm(topLevel, { recursive: true, force: true });
    await mkdir(path.dirname(topLevel), { recursive: true });
    await cp(defaultSource, topLevel, { recursive: true, dereference: true });
  }
}

async function relativizeSymlinks() {
  let rewritten = 0;

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);

      if (entry.isSymbolicLink()) {
        const target = await readlink(full);
        if (!path.isAbsolute(target)) continue;

        if (target === targetRoot || target.startsWith(`${targetRoot}${path.sep}`)) {
          await unlink(full);
          await symlink(path.relative(path.dirname(full), target), full);
          rewritten += 1;
          continue;
        }

        throw new Error(`符号链接指向发布目录之外：${full} -> ${target}`);
      }

      if (entry.isDirectory()) await walk(full);
    }
  }

  await walk(targetRoot);
  return rewritten;
}

await repairPackages();
const rewritten = await relativizeSymlinks();
console.log(`[prepare-standalone] 已补全运行时依赖，改写 ${rewritten} 个绝对符号链接`);
