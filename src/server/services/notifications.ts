import { prisma } from "@/server/db/client";
import { Errors } from "@/server/http/errors";

const RETENTION_DAYS = 90;
const MAX_NOTIFICATIONS_PER_USER = 200;
const SHARE_DOWNLOAD_WINDOW_MS = 60 * 60 * 1000;
const pruneCheckedAt = new Map<string, number>();

async function pruneNotifications(userId: string): Promise<void> {
  const now = Date.now();
  const last = pruneCheckedAt.get(userId) ?? 0;
  if (now - last < 60 * 60 * 1000) return;
  pruneCheckedAt.set(userId, now);

  await prisma.notification.deleteMany({
    where: {
      userId,
      createdAt: { lt: new Date(now - RETENTION_DAYS * 24 * 60 * 60 * 1000) },
    },
  });

  const excess = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    skip: MAX_NOTIFICATIONS_PER_USER,
    select: { id: true },
    take: 200,
  });
  if (excess.length > 0) {
    await prisma.notification.deleteMany({
      where: { id: { in: excess.map((item) => item.id) } },
    });
  }
}

export type NotificationView = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
};

/** 通知失败不影响主业务，但必须留下服务端错误。 */
export async function createNotification(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string | null;
}): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        link: input.link ?? null,
      },
    });
    await pruneNotifications(input.userId);
  } catch (error) {
    console.error("[notification] 创建通知失败", error);
  }
}

/** 分享下载通知按 1 小时窗口聚合，避免同一分享反复下载造成通知轰炸。 */
export async function createShareDownloadNotification(
  userId: string,
  fileName: string,
  folderArchive: boolean,
): Promise<void> {
  try {
    const since = new Date(Date.now() - SHARE_DOWNLOAD_WINDOW_MS);
    const existing = await prisma.notification.findFirst({
      where: { userId, type: "share.download", read: false, createdAt: { gte: since } },
      select: { id: true },
    });
    if (existing) return;

    await createNotification({
      userId,
      type: "share.download",
      title: folderArchive ? "分享文件夹被下载" : "分享文件被下载",
      body: `「${fileName}」通过分享链接被下载。`,
      link: "/shares",
    });
  } catch (error) {
    console.error("[notification] 创建分享下载通知失败", error);
  }
}

export async function listNotifications(userId: string, limit = 20) {
  await pruneNotifications(userId);
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: Math.min(50, Math.max(1, limit)),
    }),
    prisma.notification.count({ where: { userId, read: false } }),
  ]);

  return {
    items: rows.map<NotificationView>((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      link: row.link,
      read: row.read,
      createdAt: row.createdAt.toISOString(),
    })),
    unread,
  };
}

export async function markNotificationRead(userId: string, id: string): Promise<void> {
  await prisma.notification.updateMany({
    where: { id, userId },
    data: { read: true },
  });
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  await prisma.notification.updateMany({
    where: { userId, read: false },
    data: { read: true },
  });
}

export async function clearNotifications(userId: string): Promise<void> {
  await prisma.notification.deleteMany({ where: { userId } });
}

export async function deleteNotification(userId: string, id: string): Promise<void> {
  const result = await prisma.notification.deleteMany({ where: { id, userId } });
  if (result.count === 0) throw Errors.notFound("通知不存在");
}