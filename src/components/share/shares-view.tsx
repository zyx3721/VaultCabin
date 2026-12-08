"use client";

import { Copy, Link2, Share2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@/components/ui";
import { Tooltip } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { FileIcon } from "@/components/files/file-icon";
import { api } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { formatDate } from "@/lib/format";
import type { ShareView } from "@/lib/types";

const STATUS_META: Record<
  ShareView["status"],
  { label: string; tone: "success" | "warning" | "danger" }
> = {
  active: { label: "生效中", tone: "success" },
  expired: { label: "已过期", tone: "warning" },
  exhausted: { label: "次数用尽", tone: "warning" },
  invalid: { label: "已失效", tone: "danger" },
};

export function SharesView() {
  const toast = useToast();
  const { data, isLoading, mutate } = useSWR<{ shares: ShareView[] }>("/api/shares", api.get);
  const [confirmDelete, setConfirmDelete] = useState<ShareView | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handler = () => void mutate();
    window.addEventListener("vaultcabin:shares-changed", handler);
    return () => window.removeEventListener("vaultcabin:shares-changed", handler);
  }, [mutate]);

  const shares = data?.shares ?? [];

  const copyLink = async (share: ShareView) => {
    try {
      const link = `${window.location.origin}/s/${share.token}`;
      const text = share.accessCode ? `${link} 提取码：${share.accessCode}` : link;
      await copyText(text);
      toast.success(share.accessCode ? "链接和提取码已复制" : "分享链接已复制");
    } catch {
      toast.error("复制失败，请手动复制");
    }
  };

  const remove = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await api.delete(`/api/shares/${confirmDelete.id}`);
      toast.success("分享已取消");
      setConfirmDelete(null);
      void mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "取消失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">我的分享</h2>
        <p className="mt-0.5 text-sm text-muted">
          管理已创建的分享链接。复制时会一并复制提取码，取消分享后链接立即失效。
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : shares.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<Share2 className="size-6" />}
            title="还没有创建分享"
            description="在文件列表中选择文件或文件夹，点击「分享」即可生成链接"
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">分享内容</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">所属空间</th>
                  <th className="w-24 px-4 py-2.5 text-center font-medium">状态</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">提取码</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">过期时间</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">下载次数</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shares.map((share) => {
                  const meta = STATUS_META[share.status];
                  return (
                    <tr key={share.id} className="hover:bg-surface-muted/50">
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <FileIcon
                            name={share.name}
                            kind={share.kind}
                            className="size-5 shrink-0"
                          />
                          <div className="min-w-0">
                            <Tooltip content={share.name} className="min-w-0 max-w-full">
                              <p className="truncate text-foreground">{share.name}</p>
                            </Tooltip>
                            <p className="text-xs text-muted">
                              {share.kind === "file" ? "文件" : "文件夹"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {share.spaceName ? (
                          <Badge tone="primary">{share.spaceName}</Badge>
                        ) : (
                          <span className="text-muted">个人空间</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {share.accessCode ? (
                          <span className="font-mono text-foreground">{share.accessCode}</span>
                        ) : share.hasPassword ? (
                          <span className="text-muted">已设置</span>
                        ) : (
                          <span className="text-muted">无</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-muted">
                        {share.expiresAt ? formatDate(share.expiresAt) : "永久有效"}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-muted">
                        {share.downloadCount}
                        {share.maxDownloads ? ` / ${share.maxDownloads}` : " / 不限"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void copyLink(share)}
                            disabled={share.status === "invalid"}
                          >
                            <Copy className="size-3.5" />
                            复制
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger-soft"
                            onClick={() => setConfirmDelete(share)}
                          >
                            <Trash2 className="size-3.5" />
                            取消
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-xs text-muted">
        <Link2 className="mt-0.5 size-4 shrink-0" />
        <p>
          分享链接格式为 <code className="rounded bg-surface-muted px-1">/s/&lt;token&gt;</code>
          ，访客输入提取码后即可查看和下载。若原文件已删除或分享已过期，链接会自动失效。
        </p>
      </div>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="取消分享"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
              保留
            </Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              取消分享
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定要取消「{confirmDelete?.name}」的分享吗？
        </p>
        <p className="mt-2 text-xs text-muted">取消后该链接立即失效，已发出的链接将无法访问。</p>
      </Modal>
    </div>
  );
}