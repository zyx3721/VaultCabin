import { prisma } from "@/server/db/client";
import { Errors } from "@/server/http/errors";
import {
  buildPathsForItems,
  getAccessibleFile,
  getAccessibleFolder,
  toFileView,
  toFolderView,
  type FileView,
  type FolderView,
} from "./files";
import { getUserSpaceIds } from "./spaces";

export type FavoriteView =
  | (FileView & { favoritedAt: string })
  | (FolderView & { favoritedAt: string });

type TargetInput = { fileId?: string | null; folderId?: string | null };

function normalizeTarget(input: TargetInput) {
  const fileId = input.fileId?.trim() || null;
  const folderId = input.folderId?.trim() || null;
  if (Boolean(fileId) === Boolean(folderId)) {
    throw Errors.invalid("请选择要收藏的文件或文件夹");
  }
  return { fileId, folderId };
}

export async function setFavorite(
  userId: string,
  input: TargetInput & { favorite: boolean },
): Promise<{ favorite: boolean }> {
  const { fileId, folderId } = normalizeTarget(input);

  if (input.favorite) {
    if (fileId) {
      await getAccessibleFile(userId, fileId, "read");
      await prisma.favorite.upsert({
        where: { userId_fileId: { userId, fileId } },
        update: {},
        create: { userId, fileId },
      });
    } else if (folderId) {
      await getAccessibleFolder(userId, folderId, "read");
      await prisma.favorite.upsert({
        where: { userId_folderId: { userId, folderId } },
        update: {},
        create: { userId, folderId },
      });
    }
  } else if (fileId) {
    await prisma.favorite.deleteMany({ where: { userId, fileId } });
  } else if (folderId) {
    await prisma.favorite.deleteMany({ where: { userId, folderId } });
  }

  return { favorite: input.favorite };
}

export async function listFavorites(userId: string) {
  const [favorites, spaceIds] = await Promise.all([
    prisma.favorite.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        file: { include: { space: { select: { name: true } } } },
        folder: { include: { space: { select: { name: true } } } },
      },
      take: 500,
    }),
    getUserSpaceIds(userId),
  ]);

  const spaceSet = new Set(spaceIds);
  const canAccess = (resource: { ownerId: string; spaceId: string | null }) =>
    resource.spaceId ? spaceSet.has(resource.spaceId) : resource.ownerId === userId;

  const items: FavoriteView[] = [];

  for (const favorite of favorites) {
    if (favorite.file && !favorite.file.deletedAt && canAccess(favorite.file)) {
      items.push({
        ...toFileView(favorite.file, true),
        spaceName: favorite.file.space?.name ?? null,
        favoritedAt: favorite.createdAt.toISOString(),
      });
    } else if (favorite.folder && !favorite.folder.deletedAt && canAccess(favorite.folder)) {
      items.push({
        ...toFolderView(favorite.folder, true),
        spaceName: favorite.folder.space?.name ?? null,
        favoritedAt: favorite.createdAt.toISOString(),
      });
    }
  }

  const paths = await buildPathsForItems(
    items.map((item) =>
      item.kind === "file"
        ? { id: item.id, name: item.name, folderId: item.folderId }
        : { id: item.id, name: item.name, parentId: item.parentId },
    ),
  );

  return items.map((item) => ({ ...item, path: paths.get(item.id) ?? item.name }));
}