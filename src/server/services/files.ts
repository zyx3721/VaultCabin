import path from "node:path";
import {
  Prisma,
  type File as FileRecord,
  type Folder as FolderRecord,
} from "@/generated/prisma";
import { RECENT_FILES_LIMIT } from "@/lib/constants";
import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";
import {
  assertScopeWrite,
  getSpaceRole,
  getUserSpaceIds,
  isSpaceWriteRole,
  type AccessScope,
} from "./spaces";

export type FolderView = {
  kind: "folder";
  id: string;
  name: string;
  parentId: string | null;
  spaceId: string | null;
  spaceName?: string | null;
  creatorName?: string | null;
  lastModifierName?: string | null;
  path?: string;
  size?: number;
  updatedAt: string;
  starred: boolean;
};

export type FileView = {
  kind: "file";
  id: string;
  name: string;
  folderId: string | null;
  size: number;
  mimeType: string;
  sha256: string;
  updatedAt: string;
  starred: boolean;
  spaceName?: string | null;
  creatorName?: string | null;
  lastModifierName?: string | null;
  path?: string;
};

export type BreadcrumbItem = { id: string; name: string };
export type FileTypeFilter = "image" | "video" | "audio" | "document" | "archive" | "other";
export type SortField = "name" | "size" | "updatedAt";
export type SortOrder = "asc" | "desc";
export type ZipEntry = { path: string; storageKey: string; size: number };

export type ListOptions = {
  sort?: SortField;
  order?: SortOrder;
  type?: FileTypeFilter;
  offset?: number;
  limit?: number;
};

const MAX_NAME_LENGTH = 255;
const MAX_FOLDER_DEPTH = 64;
const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;
const MAX_ZIP_ENTRIES = 5000;

export function scopeWhere(scope: AccessScope): {
  ownerId?: string;
  spaceId?: string | null;
} {
  return scope.spaceId
    ? { spaceId: scope.spaceId }
    : { ownerId: scope.userId, spaceId: null };
}

export function toFolderView(folder: FolderRecord, starred = false): FolderView {
  return {
    kind: "folder",
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId,
    spaceId: folder.spaceId,
    creatorName: folder.creatorName ?? null,
    lastModifierName: folder.lastModifierName ?? null,
    updatedAt: folder.updatedAt.toISOString(),
    starred,
  };
}

export function toFileView(file: FileRecord, starred = false): FileView {
  return {
    kind: "file",
    id: file.id,
    name: file.name,
    folderId: file.folderId,
    size: file.size,
    mimeType: file.mimeType,
    sha256: file.sha256,
    updatedAt: file.updatedAt.toISOString(),
    starred,
    creatorName: file.creatorName ?? null,
    lastModifierName: file.lastModifierName ?? null,
  };
}

export function normalizeName(raw: string): string {
  const name = raw.trim();
  if (!name) throw Errors.invalid("名称不能为空");
  if (name.length > MAX_NAME_LENGTH) throw Errors.invalid(`名称不能超过 ${MAX_NAME_LENGTH} 个字符`);
  if (/[/\\\0]/.test(name)) throw Errors.invalid("名称不能包含斜杠或空字符");
  if (name === "." || name === "..") throw Errors.invalid("名称不合法");
  return name;
}

function parseFolderPath(raw: string): string[] {
  if (!raw.includes("/") && !raw.includes("\\")) return [normalizeName(raw)];

  const segments = raw.split(/[/\\]/).map((segment) => segment.trim());
  if (segments.some((segment) => !segment)) {
    throw Errors.invalid("路径中不能包含空的文件夹名称");
  }
  if (segments.length > MAX_FOLDER_DEPTH) {
    throw Errors.invalid("文件夹层级过深");
  }
  return segments.map((segment) => normalizeName(segment));
}

export async function getFolderOrThrow(
  scope: AccessScope,
  folderId: string,
): Promise<FolderRecord> {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, deletedAt: null, ...scopeWhere(scope) },
  });
  if (!folder) throw Errors.notFound("文件夹不存在");
  return folder;
}

export async function getFileOrThrow(
  scope: AccessScope,
  fileId: string,
): Promise<FileRecord> {
  const file = await prisma.file.findFirst({
    where: { id: fileId, deletedAt: null, ...scopeWhere(scope) },
  });
  if (!file) throw Errors.notFound("文件不存在");
  return file;
}

async function assertResourceAccess(
  userId: string,
  resource: { ownerId: string; spaceId: string | null },
  mode: "read" | "write",
): Promise<void> {
  if (!resource.spaceId) {
    if (resource.ownerId !== userId) throw Errors.notFound("资源不存在");
    return;
  }

  const role = await getSpaceRole(userId, resource.spaceId);
  if (!role) throw Errors.forbidden("没有该资源的访问权限");
  if (mode === "write" && !isSpaceWriteRole(role)) {
    throw Errors.forbidden("当前角色为只读，无法执行该操作");
  }
}

export async function getAccessibleFile(
  userId: string,
  fileId: string,
  mode: "read" | "write" = "read",
) {
  const file = await prisma.file.findFirst({
    where: { id: fileId, deletedAt: null },
    include: { blob: true },
  });
  if (!file) throw Errors.notFound("文件不存在");
  await assertResourceAccess(userId, file, mode);
  return file;
}

export async function getAccessibleFolder(
  userId: string,
  folderId: string,
  mode: "read" | "write" = "read",
): Promise<FolderRecord> {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, deletedAt: null },
  });
  if (!folder) throw Errors.notFound("文件夹不存在");
  await assertResourceAccess(userId, folder, mode);
  return folder;
}

export async function getBreadcrumb(
  scope: AccessScope,
  folderId: string | null,
): Promise<BreadcrumbItem[]> {
  if (!folderId) return [];
  const crumbs: BreadcrumbItem[] = [];
  let currentId: string | null = folderId;
  let depth = 0;

  while (currentId && depth < MAX_FOLDER_DEPTH) {
    const folder: FolderRecord | null = await prisma.folder.findFirst({
      where: { id: currentId, deletedAt: null, ...scopeWhere(scope) },
    });
    if (!folder) {
      if (depth === 0) throw Errors.notFound("文件夹不存在");
      break;
    }
    crumbs.unshift({ id: folder.id, name: folder.name });
    currentId = folder.parentId;
    depth += 1;
  }

  return crumbs;
}

export async function uniqueItemName(
  scope: AccessScope,
  folderId: string | null,
  desiredName: string,
  excludeId?: string,
): Promise<string> {
  const extension = path.extname(desiredName);
  const base = extension && desiredName !== extension ? desiredName.slice(0, -extension.length) : desiredName;
  let candidate = desiredName;
  let suffix = 1;

  for (;;) {
    const [fileConflict, folderConflict] = await Promise.all([
      prisma.file.findFirst({
        where: {
          ...scopeWhere(scope),
          folderId,
          name: candidate,
          deletedAt: null,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        select: { id: true },
      }),
      prisma.folder.findFirst({
        where: {
          ...scopeWhere(scope),
          parentId: folderId,
          name: candidate,
          deletedAt: null,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        select: { id: true },
      }),
    ]);

    if (!fileConflict && !folderConflict) return candidate;
    candidate = `${base} (${suffix})${extension}`;
    suffix += 1;
    if (suffix > 1000) throw Errors.conflict("同名文件过多，请重命名后再试");
  }
}

function mimeFilter(type: FileTypeFilter): Prisma.FileWhereInput {
  const image: Prisma.FileWhereInput = { mimeType: { startsWith: "image/" } };
  const video: Prisma.FileWhereInput = { mimeType: { startsWith: "video/" } };
  const audio: Prisma.FileWhereInput = { mimeType: { startsWith: "audio/" } };
  const document: Prisma.FileWhereInput = {
    OR: [
      { mimeType: { startsWith: "text/" } },
      { mimeType: "application/pdf" },
      { mimeType: "application/json" },
      { mimeType: { startsWith: "application/msword" } },
      { mimeType: { startsWith: "application/vnd.openxmlformats-officedocument" } },
      { mimeType: "application/vnd.ms-excel" },
      { mimeType: "application/vnd.ms-powerpoint" },
    ],
  };
  const archive: Prisma.FileWhereInput = {
    OR: [
      { mimeType: "application/zip" },
      { mimeType: { contains: "rar" } },
      { mimeType: { contains: "7z" } },
      { mimeType: { contains: "gzip" } },
      { mimeType: "application/x-tar" },
    ],
  };

  switch (type) {
    case "image":
      return image;
    case "video":
      return video;
    case "audio":
      return audio;
    case "document":
      return document;
    case "archive":
      return archive;
    case "other":
      return { NOT: { OR: [image, video, audio, document, archive] } };
    default:
      return {};
  }
}

async function favoriteSets(userId: string, fileIds: string[], folderIds: string[]) {
  if (fileIds.length === 0 && folderIds.length === 0) {
    return { files: new Set<string>(), folders: new Set<string>() };
  }

  const favorites = await prisma.favorite.findMany({
    where: {
      userId,
      OR: [
        ...(fileIds.length > 0 ? [{ fileId: { in: fileIds } }] : []),
        ...(folderIds.length > 0 ? [{ folderId: { in: folderIds } }] : []),
      ],
    },
    select: { fileId: true, folderId: true },
  });

  return {
    files: new Set(favorites.map((item) => item.fileId).filter((id): id is string => Boolean(id))),
    folders: new Set(favorites.map((item) => item.folderId).filter((id): id is string => Boolean(id))),
  };
}

/** 批量计算文件夹的递归总大小（含所有后代文件），供列表页展示。 */
async function folderRecursiveSizes(
  scope: AccessScope,
  rootIds: string[],
): Promise<Map<string, number>> {
  if (rootIds.length === 0) return new Map();

  // 逐层收集当前页文件夹的子树，避免全量扫描整个作用域。
  const childrenOf = new Map<string, string[]>();
  let frontier = [...rootIds];
  while (frontier.length > 0) {
    const children = await prisma.folder.findMany({
      where: { ...scopeWhere(scope), parentId: { in: frontier }, deletedAt: null },
      select: { id: true, parentId: true },
    });
    for (const child of children) {
      if (!child.parentId) continue;
      childrenOf.set(child.parentId, [
        ...(childrenOf.get(child.parentId) ?? []),
        child.id,
      ]);
    }
    frontier = children.map((child) => child.id);
  }

  const allIds = new Set(rootIds);
  for (const ids of childrenOf.values()) {
    for (const id of ids) allIds.add(id);
  }

  const grouped = await prisma.file.groupBy({
    by: ["folderId"],
    where: { ...scopeWhere(scope), folderId: { in: [...allIds] }, deletedAt: null },
    _sum: { size: true },
  });
  const directSize = new Map<string, number>();
  for (const row of grouped) {
    if (row.folderId) directSize.set(row.folderId, row._sum.size ?? 0);
  }

  const result = new Map<string, number>();
  for (const rootId of rootIds) {
    let total = 0;
    const stack = [rootId];
    while (stack.length > 0) {
      const id = stack.pop()!;
      total += directSize.get(id) ?? 0;
      for (const child of childrenOf.get(id) ?? []) stack.push(child);
    }
    result.set(rootId, total);
  }
  return result;
}

export async function listFolder(
  scope: AccessScope,
  folderId: string | null,
  options: ListOptions = {},
) {
  if (folderId) await getFolderOrThrow(scope, folderId);

  const sort = options.sort ?? "name";
  const order = options.order ?? "asc";
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, options.limit ?? DEFAULT_PAGE_SIZE));

  const folderOrderBy: Prisma.FolderOrderByWithRelationInput =
    sort === "updatedAt" ? { updatedAt: order } : { name: order };

  const fileWhere: Prisma.FileWhereInput = {
    ...scopeWhere(scope),
    folderId,
    deletedAt: null,
    ...(options.type ? mimeFilter(options.type) : {}),
  };

  const fileOrderBy: Prisma.FileOrderByWithRelationInput =
    sort === "size"
      ? { size: order }
      : sort === "updatedAt"
        ? { updatedAt: order }
        : { name: order };

  const [folders, files, totalFiles, breadcrumb] = await Promise.all([
    prisma.folder.findMany({
      where: { ...scopeWhere(scope), parentId: folderId, deletedAt: null },
      orderBy: folderOrderBy,
    }),
    prisma.file.findMany({
      where: fileWhere,
      orderBy: fileOrderBy,
      skip: offset,
      take: limit,
    }),
    prisma.file.count({ where: fileWhere }),
    getBreadcrumb(scope, folderId),
  ]);

  const starred = await favoriteSets(
    scope.userId,
    files.map((file) => file.id),
    folders.map((folder) => folder.id),
  );
  const folderSizes = await folderRecursiveSizes(scope, folders.map((folder) => folder.id));

  return {
    folderId,
    breadcrumb,
    folders: folders.map((folder) => ({
      ...toFolderView(folder, starred.folders.has(folder.id)),
      size: folderSizes.get(folder.id) ?? 0,
    })),
    files: files.map((file) => toFileView(file, starred.files.has(file.id))),
    totalFiles,
    hasMore: offset + files.length < totalFiles,
    sort,
    order,
    type: options.type ?? null,
  };
}

/** 为搜索结果构建相对根目录的展示路径（分隔符使用反斜杠，根级只返回名称）。 */
async function buildSearchPaths(
  scope: AccessScope,
  files: FileRecord[],
  folders: FolderRecord[],
): Promise<Map<string, string>> {
  const parentOf = new Map<string, string | null>();
  const nameOf = new Map<string, string>();
  for (const folder of folders) {
    parentOf.set(folder.id, folder.parentId);
    nameOf.set(folder.id, folder.name);
  }

  const need = new Set<string>();
  for (const file of files) {
    if (file.folderId) need.add(file.folderId);
  }
  for (const folder of folders) {
    if (folder.parentId) need.add(folder.parentId);
  }

  let frontier = [...need].filter((id) => !parentOf.has(id));
  while (frontier.length > 0) {
    const rows = await prisma.folder.findMany({
      where: { ...scopeWhere(scope), id: { in: frontier } },
      select: { id: true, name: true, parentId: true },
    });
    const next: string[] = [];
    for (const row of rows) {
      parentOf.set(row.id, row.parentId);
      nameOf.set(row.id, row.name);
      if (row.parentId && !parentOf.has(row.parentId)) next.push(row.parentId);
    }
    frontier = next;
  }

  const pathCache = new Map<string, string>();
  const buildPath = (folderId: string | null, depth = 0): string => {
    if (!folderId || depth > MAX_FOLDER_DEPTH) return "";
    const cached = pathCache.get(folderId);
    if (cached !== undefined) return cached;
    const name = nameOf.get(folderId) ?? "";
    const parent = buildPath(parentOf.get(folderId) ?? null, depth + 1);
    const path = parent ? `${parent}\\${name}` : name;
    pathCache.set(folderId, path);
    return path;
  };

  const result = new Map<string, string>();
  for (const folder of folders) {
    result.set(folder.id, buildPath(folder.id));
  }
  for (const file of files) {
    const parent = buildPath(file.folderId);
    result.set(file.id, parent ? `${parent}\\${file.name}` : file.name);
  }
  return result;
}

export async function buildPathsForItems(
  items: Array<{ id: string; name: string; folderId?: string | null; parentId?: string | null }>,
): Promise<Map<string, string>> {
  const parentOf = new Map<string, string | null>();
  const nameOf = new Map<string, string>();
  const needed = new Set<string>();

  for (const item of items) {
    const parentId = item.folderId !== undefined ? item.folderId : item.parentId;
    if (parentId) needed.add(parentId);
  }

  let frontier = [...needed];
  while (frontier.length > 0) {
    const rows = await prisma.folder.findMany({
      where: { id: { in: frontier }, deletedAt: null },
      select: { id: true, name: true, parentId: true },
    });
    const next: string[] = [];
    for (const row of rows) {
      parentOf.set(row.id, row.parentId);
      nameOf.set(row.id, row.name);
      if (row.parentId && !parentOf.has(row.parentId)) next.push(row.parentId);
    }
    frontier = next;
  }

  const cache = new Map<string, string>();
  const build = (folderId: string | null, depth = 0): string => {
    if (!folderId || depth > MAX_FOLDER_DEPTH) return "";
    const cached = cache.get(folderId);
    if (cached !== undefined) return cached;
    const name = nameOf.get(folderId) ?? "";
    if (!name) return "";
    const parent = build(parentOf.get(folderId) ?? null, depth + 1);
    const path = parent ? `${parent}\\${name}` : name;
    cache.set(folderId, path);
    return path;
  };

  const result = new Map<string, string>();
  for (const item of items) {
    const parentId =
      item.folderId !== undefined ? item.folderId : (item.parentId ?? null);
    const parent = build(parentId);
    result.set(item.id, parent ? `${parent}\\${item.name}` : item.name);
  }
  return result;
}

export async function searchItems(
  scope: AccessScope,
  query: string,
  type?: FileTypeFilter,
) {
  const keyword = query.trim().slice(0, 100);
  if (!keyword) return { folders: [], files: [] };

  const [folders, files] = await Promise.all([
    prisma.folder.findMany({
      where: {
        ...scopeWhere(scope),
        deletedAt: null,
        name: { contains: keyword },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.file.findMany({
      where: {
        ...scopeWhere(scope),
        deletedAt: null,
        name: { contains: keyword },
        ...(type ? mimeFilter(type) : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);

  const starred = await favoriteSets(
    scope.userId,
    files.map((file) => file.id),
    folders.map((folder) => folder.id),
  );
  const paths = await buildSearchPaths(scope, files, folders);
  const folderSizes = await folderRecursiveSizes(scope, folders.map((folder) => folder.id));

  return {
    folders: folders.map((folder) => ({
      ...toFolderView(folder, starred.folders.has(folder.id)),
      path: paths.get(folder.id) ?? folder.name,
      size: folderSizes.get(folder.id) ?? 0,
    })),
    files: files.map((file) => ({
      ...toFileView(file, starred.files.has(file.id)),
      path: paths.get(file.id) ?? file.name,
    })),
  };
}

export async function listRecentFiles(userId: string, limit = RECENT_FILES_LIMIT) {
  const spaceIds = await getUserSpaceIds(userId);
  const access: Prisma.FileWhereInput[] = [
    { ownerId: userId, spaceId: null },
    ...(spaceIds.length > 0 ? [{ spaceId: { in: spaceIds } }] : []),
  ];

  const rows = await prisma.fileAccess.findMany({
    where: {
      userId,
      file: { deletedAt: null, OR: access },
    },
    include: {
      file: { include: { space: { select: { name: true } } } },
    },
    orderBy: { accessedAt: "desc" },
    take: Math.min(RECENT_FILES_LIMIT, Math.max(1, limit)),
  });

  const starred = await favoriteSets(
    userId,
    rows.map((row) => row.file.id),
    [],
  );
  const items = rows.map(({ file, accessedAt }) => ({
    ...toFileView(file, starred.files.has(file.id)),
    spaceName: file.space?.name ?? null,
    lastAccessedAt: accessedAt.toISOString(),
  }));
  const paths = await buildPathsForItems(
    items.map((item) => ({ id: item.id, name: item.name, folderId: item.folderId })),
  );
  return items.map((item) => ({ ...item, path: paths.get(item.id) ?? item.name }));
}

/** 按用户记录文件访问时间，团队空间内他人创建的文件同样计入。 */
export async function touchFileAccess(userId: string, fileId: string): Promise<void> {
  await prisma.fileAccess.upsert({
    where: { userId_fileId: { userId, fileId } },
    create: { userId, fileId },
    update: { accessedAt: new Date() },
  });

  try {
    await pruneFileAccess(userId);
  } catch (error) {
    console.error("[files] 清理最近访问记录失败", error);
  }
}

/** 仅保留每个用户最近访问的 RECENT_FILES_LIMIT 条记录。 */
async function pruneFileAccess(userId: string): Promise<void> {
  const cutoff = await prisma.fileAccess.findFirst({
    where: { userId },
    orderBy: [{ accessedAt: "desc" }, { id: "desc" }],
    skip: RECENT_FILES_LIMIT - 1,
    select: { accessedAt: true, id: true },
  });
  if (!cutoff) return;

  await prisma.fileAccess.deleteMany({
    where: {
      userId,
      OR: [
        { accessedAt: { lt: cutoff.accessedAt } },
        { accessedAt: cutoff.accessedAt, id: { lt: cutoff.id } },
      ],
    },
  });
}

/** 当前用户的展示名称，用于记录创建者与最后修改人。 */
export async function getUserDisplayName(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });
  return user?.name ?? null;
}

export async function createFolder(
  scope: AccessScope,
  input: { name: string; parentId?: string | null },
): Promise<FolderView> {
  assertScopeWrite(scope);
  const segments = parseFolderPath(input.name);
  const parentId = input.parentId ?? null;
  if (parentId) await getFolderOrThrow(scope, parentId);
  const creatorName = await getUserDisplayName(scope.userId);

  if (segments.length === 1) {
    const finalName = await uniqueItemName(scope, parentId, segments[0]);
    const folder = await prisma.folder.create({
      data: {
        ownerId: scope.userId,
        creatorName,
        lastModifierName: creatorName,
        spaceId: scope.spaceId,
        name: finalName,
        parentId,
      },
    });

    await audit({
      userId: scope.userId,
      action: "folder.create",
      resourceType: "folder",
      resourceId: folder.id,
      metadata: { name: finalName, parentId, spaceId: scope.spaceId },
    });

    return toFolderView(folder);
  }

  const createdFolders: FolderRecord[] = [];
  const lastFolder = await prisma.$transaction(async (tx) => {
    let currentParentId = parentId;
    let currentFolder: FolderRecord | null = null;

    for (const name of segments) {
      const existing = await tx.folder.findFirst({
        where: {
          ...scopeWhere(scope),
          parentId: currentParentId,
          name,
          deletedAt: null,
        },
      });
      if (existing) {
        currentFolder = existing;
        currentParentId = existing.id;
        continue;
      }

      const fileConflict = await tx.file.findFirst({
        where: {
          ...scopeWhere(scope),
          folderId: currentParentId,
          name,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (fileConflict) throw Errors.invalid(`路径中已存在同名文件：${name}`);

      const folder = await tx.folder.create({
        data: {
          ownerId: scope.userId,
          creatorName,
          lastModifierName: creatorName,
          spaceId: scope.spaceId,
          name,
          parentId: currentParentId,
        },
      });
      createdFolders.push(folder);
      currentFolder = folder;
      currentParentId = folder.id;
    }

    if (!currentFolder) throw Errors.invalid("请输入文件夹名称");
    return currentFolder;
  });

  for (const folder of createdFolders) {
    await audit({
      userId: scope.userId,
      action: "folder.create",
      resourceType: "folder",
      resourceId: folder.id,
      metadata: { name: folder.name, parentId: folder.parentId, spaceId: scope.spaceId },
    });
  }

  return toFolderView(lastFolder);
}

async function isDescendant(
  scope: AccessScope,
  candidateId: string,
  ancestorId: string,
): Promise<boolean> {
  let currentId: string | null = candidateId;
  let depth = 0;
  while (currentId && depth < MAX_FOLDER_DEPTH) {
    if (currentId === ancestorId) return true;
    const current: { parentId: string | null } | null = await prisma.folder.findFirst({
      where: { ...scopeWhere(scope), id: currentId },
      select: { parentId: true },
    });
    currentId = current?.parentId ?? null;
    depth += 1;
  }
  return false;
}

export async function updateFolder(
  scope: AccessScope,
  folderId: string,
  input: { name?: string; parentId?: string | null },
): Promise<FolderView> {
  assertScopeWrite(scope);
  const folder = await getFolderOrThrow(scope, folderId);
  const nextName = input.name !== undefined ? normalizeName(input.name) : folder.name;
  const nextParentId = input.parentId !== undefined ? input.parentId : folder.parentId;

  if (nextParentId) {
    if (nextParentId === folderId) throw Errors.invalid("不能把文件夹移动到自身");
    await getFolderOrThrow(scope, nextParentId);
    if (await isDescendant(scope, nextParentId, folderId)) {
      throw Errors.invalid("不能把文件夹移动到自己的子文件夹");
    }
  }

  const moved = nextParentId !== folder.parentId;
  const renamed = nextName !== folder.name;
  const finalName =
    moved || renamed
      ? await uniqueItemName(scope, nextParentId, nextName, folderId)
      : folder.name;

  const updated = await prisma.folder.update({
    where: { id: folder.id },
    data: {
      name: finalName,
      parentId: nextParentId,
      lastModifierName: await getUserDisplayName(scope.userId),
    },
  });

  await audit({
    userId: scope.userId,
    action: renamed ? "folder.rename" : "folder.move",
    resourceType: "folder",
    resourceId: folder.id,
    metadata: {
      from: { name: folder.name, parentId: folder.parentId },
      to: { name: finalName, parentId: nextParentId },
      spaceId: scope.spaceId,
    },
  });

  return toFolderView(updated);
}

export async function updateFile(
  scope: AccessScope,
  fileId: string,
  input: { name?: string; folderId?: string | null },
): Promise<FileView> {
  assertScopeWrite(scope);
  const file = await getFileOrThrow(scope, fileId);
  const nextName = input.name !== undefined ? normalizeName(input.name) : file.name;
  const nextFolderId = input.folderId !== undefined ? input.folderId : file.folderId;

  if (nextFolderId) await getFolderOrThrow(scope, nextFolderId);

  const moved = nextFolderId !== file.folderId;
  const renamed = nextName !== file.name;
  const finalName =
    moved || renamed
      ? await uniqueItemName(scope, nextFolderId, nextName, fileId)
      : file.name;

  const updated = await prisma.file.update({
    where: { id: file.id },
    data: {
      name: finalName,
      folderId: nextFolderId,
      lastModifierName: await getUserDisplayName(scope.userId),
    },
  });

  await audit({
    userId: scope.userId,
    action: renamed ? "file.rename" : "file.move",
    resourceType: "file",
    resourceId: file.id,
    metadata: {
      from: { name: file.name, folderId: file.folderId },
      to: { name: finalName, folderId: nextFolderId },
      spaceId: scope.spaceId,
    },
  });

  return toFileView(updated);
}

async function collectSubtree(scope: AccessScope, folderId: string) {
  const folderIds: string[] = [];
  const fileIds: string[] = [];
  let frontier: string[] = [folderId];

  while (frontier.length > 0) {
    const children = await prisma.folder.findMany({
      where: {
        ...scopeWhere(scope),
        parentId: { in: frontier },
        deletedAt: null,
      },
      select: { id: true },
    });
    folderIds.push(...children.map((child) => child.id));
    const files = await prisma.file.findMany({
      where: {
        ...scopeWhere(scope),
        folderId: { in: frontier },
        deletedAt: null,
      },
      select: { id: true },
    });
    fileIds.push(...files.map((file) => file.id));
    frontier = children.map((child) => child.id);
  }

  return { folderIds, fileIds };
}

export async function softDeleteFolder(
  scope: AccessScope,
  folderId: string,
): Promise<void> {
  assertScopeWrite(scope);
  const folder = await getFolderOrThrow(scope, folderId);
  const subtree = await collectSubtree(scope, folderId);
  const now = new Date();

  await prisma.$transaction([
    prisma.folder.update({
      where: { id: folder.id },
      data: { deletedAt: now, trashedFromFolderId: folder.parentId },
    }),
    prisma.folder.updateMany({
      where: { id: { in: subtree.folderIds } },
      data: { deletedAt: now },
    }),
    prisma.file.updateMany({
      where: { id: { in: subtree.fileIds } },
      data: { deletedAt: now },
    }),
    // 软删除时同步撤销分享，避免恢复后旧链接重新生效。
    prisma.share.deleteMany({
      where: {
        OR: [
          { folderId: { in: [folder.id, ...subtree.folderIds] } },
          { fileId: { in: subtree.fileIds } },
        ],
      },
    }),
  ]);

  await audit({
    userId: scope.userId,
    action: "folder.delete",
    resourceType: "folder",
    resourceId: folder.id,
    metadata: {
      name: folder.name,
      folders: subtree.folderIds.length,
      files: subtree.fileIds.length,
      spaceId: scope.spaceId,
    },
  });
}

export async function softDeleteFile(scope: AccessScope, fileId: string): Promise<void> {
  assertScopeWrite(scope);
  const file = await getFileOrThrow(scope, fileId);
  await prisma.$transaction([
    prisma.file.update({
      where: { id: file.id },
      data: { deletedAt: new Date(), trashedFromFolderId: file.folderId },
    }),
    // 与文件夹删除保持一致：软删除即撤销分享，恢复后不会复活旧链接。
    prisma.share.deleteMany({ where: { fileId: file.id } }),
  ]);
  await audit({
    userId: scope.userId,
    action: "file.delete",
    resourceType: "file",
    resourceId: file.id,
    metadata: { name: file.name, size: file.size, spaceId: scope.spaceId },
  });
}

export async function getFileForDownload(userId: string, fileId: string) {
  return getAccessibleFile(userId, fileId, "read");
}

export async function listFolderChildren(
  scope: AccessScope,
  parentId: string | null,
) {
  if (parentId) await getFolderOrThrow(scope, parentId);

  const folders = await prisma.folder.findMany({
    where: { ...scopeWhere(scope), parentId, deletedAt: null },
    select: { id: true, name: true, parentId: true },
    orderBy: { name: "asc" },
  });

  if (folders.length === 0) return [];

  const counts = await prisma.folder.groupBy({
    by: ["parentId"],
    where: {
      ...scopeWhere(scope),
      parentId: { in: folders.map((folder) => folder.id) },
      deletedAt: null,
    },
    _count: { _all: true },
  });
  const childCounts = new Map(
    counts
      .filter((item) => item.parentId)
      .map((item) => [item.parentId as string, item._count._all]),
  );

  return folders.map((folder) => ({
    ...folder,
    hasChildren: (childCounts.get(folder.id) ?? 0) > 0,
  }));
}

export async function batchDelete(
  scope: AccessScope,
  fileIds: string[],
  folderIds: string[],
) {
  assertScopeWrite(scope);
  let deleted = 0;
  const failed: string[] = [];

  for (const fileId of fileIds) {
    try {
      await softDeleteFile(scope, fileId);
      deleted += 1;
    } catch {
      failed.push(fileId);
    }
  }
  for (const folderId of folderIds) {
    try {
      await softDeleteFolder(scope, folderId);
      deleted += 1;
    } catch {
      failed.push(folderId);
    }
  }

  return { deleted, failed };
}

export async function batchMove(
  scope: AccessScope,
  fileIds: string[],
  folderIds: string[],
  targetFolderId: string | null,
) {
  assertScopeWrite(scope);
  if (targetFolderId) await getFolderOrThrow(scope, targetFolderId);

  let moved = 0;
  const failed: string[] = [];

  for (const fileId of fileIds) {
    try {
      await updateFile(scope, fileId, { folderId: targetFolderId });
      moved += 1;
    } catch {
      failed.push(fileId);
    }
  }
  for (const folderId of folderIds) {
    try {
      await updateFolder(scope, folderId, { parentId: targetFolderId });
      moved += 1;
    } catch {
      failed.push(folderId);
    }
  }

  return { moved, failed };
}

export async function collectZipEntries(
  scope: AccessScope,
  fileIds: string[],
  folderIds: string[],
): Promise<ZipEntry[]> {
  const entries: ZipEntry[] = [];

  if (fileIds.length > 0) {
    const files = await prisma.file.findMany({
      where: { ...scopeWhere(scope), id: { in: fileIds }, deletedAt: null },
      include: { blob: true },
    });
    for (const file of files) {
      entries.push({ path: file.name, storageKey: file.blob.storageKey, size: file.size });
    }
  }

  for (const folderId of folderIds) {
    const folder = await prisma.folder.findFirst({
      where: { ...scopeWhere(scope), id: folderId, deletedAt: null },
    });
    if (!folder) continue;

    const queue: Array<{ id: string; path: string }> = [{ id: folder.id, path: folder.name }];
    let depth = 0;

    while (queue.length > 0 && depth < MAX_FOLDER_DEPTH && entries.length < MAX_ZIP_ENTRIES) {
      const current = queue.shift() as { id: string; path: string };
      const [children, files] = await Promise.all([
        prisma.folder.findMany({
          where: { ...scopeWhere(scope), parentId: current.id, deletedAt: null },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        }),
        prisma.file.findMany({
          where: { ...scopeWhere(scope), folderId: current.id, deletedAt: null },
          include: { blob: true },
          orderBy: { name: "asc" },
        }),
      ]);

      for (const child of children) {
        queue.push({ id: child.id, path: `${current.path}/${child.name}` });
      }
      for (const file of files) {
        if (entries.length >= MAX_ZIP_ENTRIES) break;
        entries.push({
          path: `${current.path}/${file.name}`,
          storageKey: file.blob.storageKey,
          size: file.size,
        });
      }
      depth += 1;
    }
  }

  return entries;
}

export async function getUserStats(userId: string) {
  const where = { ownerId: userId, spaceId: null, deletedAt: null };
  const [folderCount, fileCount, aggregate] = await Promise.all([
    prisma.folder.count({ where }),
    prisma.file.count({ where }),
    prisma.file.aggregate({ where, _sum: { size: true } }),
  ]);

  return {
    folderCount,
    fileCount,
    logicalBytes: aggregate._sum.size ?? 0,
  };
}