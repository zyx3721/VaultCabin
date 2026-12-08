"use client";

import { Copy, Link2, Settings2, Share2, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { SelectMenu } from "@/components/ui/select-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { PathTooltipContent } from "@/components/ui/path-tooltip-content";
import { useToast } from "@/components/ui/toast";
import { FileIcon } from "@/components/files/file-icon";
import { api } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { isSpaceManageRole } from "@/lib/spaces";
import type { ShareView, SpaceView } from "@/lib/types";

const STATUS_META: Record<
  ShareView["status"],
  { label: string; tone: "success" | "warning" | "danger" }
> = {
  active: { label: "生效中", tone: "success" },
  expired: { label: "已过期", tone: "warning" },
  exhausted: { label: "次数用尽", tone: "warning" },
  invalid: { label: "已失效", tone: "danger" },
};

type ShareTab = "mine" | "space";

type SpaceSharesResponse = {
  space: { id: string; name: string };
  shares: ShareView[];
  total: number;
  page: number;
  pageSize: number;
};

type SharesResponse = {
  shares: ShareView[];
  total: number;
  page: number;
  pageSize: number;
};

export function SharesView() {
  const toast = useToast();
  const [tab, setTab] = useState<ShareTab>("mine");
  const [spaceSelection, setSpaceSelection] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<ShareView | null>(null);
  const [busy, setBusy] = useState(false);
  const [manageTarget, setManageTarget] = useState<ShareView | null>(null);
  const [manageExpiry, setManageExpiry] = useState("keep");
  const [manageLimit, setManageLimit] = useState("keep");
  const [resetCount, setResetCount] = useState(false);
  const [regenerate, setRegenerate] = useState(false);
  const [manageBusy, setManageBusy] = useState(false);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [minePage, setMinePage] = useState(1);
  const [spacePage, setSpacePage] = useState(1);
  const pageSize = 20;

  const {
    data: mineData,
    isLoading: mineLoading,
    error: mineError,
    mutate: mutateMine,
  } = useSWR<SharesResponse>(
    `/api/shares?page=${minePage}&pageSize=${pageSize}`,
    api.get,
  );

  const { data: spacesData, isLoading: spacesLoading } = useSWR<{ spaces: SpaceView[] }>(
    "/api/spaces",
    api.get,
  );
  const managedSpaces = (spacesData?.spaces ?? []).filter((space) =>
    isSpaceManageRole(space.role),
  );
  const showSpaceTab = managedSpaces.length > 0;
  const activeTab: ShareTab = showSpaceTab ? tab : "mine";

  const activeSpaceId = managedSpaces.some((space) => space.id === spaceSelection)
    ? spaceSelection
    : (managedSpaces[0]?.id ?? "");
  const activeSpace = managedSpaces.find((space) => space.id === activeSpaceId) ?? null;

  const {
    data: spaceData,
    error: spaceError,
    isLoading: spaceLoading,
    mutate: mutateSpace,
  } = useSWR<SpaceSharesResponse>(
    activeTab === "space" && activeSpaceId
      ? `/api/spaces/${activeSpaceId}/shares?page=${spacePage}&pageSize=${pageSize}`
      : null,
    api.get,
  );

  useEffect(() => {
    const handler = () => {
      void mutateMine();
      void mutateSpace();
    };
    window.addEventListener("vaultcabin:shares-changed", handler);
    return () => window.removeEventListener("vaultcabin:shares-changed", handler);
  }, [mutateMine, mutateSpace]);

  const shares = activeTab === "mine" ? (mineData?.shares ?? []) : (spaceData?.shares ?? []);
  const isLoading = activeTab === "mine" ? mineLoading : spaceLoading;
  const activeTotal = activeTab === "mine" ? (mineData?.total ?? 0) : (spaceData?.total ?? 0);
  const activePage = activeTab === "mine" ? minePage : spacePage;
  const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize));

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
    const share = confirmDelete;
    if (!share) return;
    setBusy(true);
    try {
      await api.delete(`/api/shares/${share.id}`);
      toast.success(
        activeTab === "space" && !share.isOwner
          ? "分享已取消，创建者已收到通知"
          : "分享已取消",
      );
      setConfirmDelete(null);
      void mutateMine();
      void mutateSpace();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "取消失败");
    } finally {
      setBusy(false);
    }
  };

  const openManage = (share: ShareView) => {
    setManageTarget(share);
    setManageExpiry("keep");
    setManageLimit("keep");
    setResetCount(false);
    setRegenerate(false);
    setNewCode(null);
  };

  const saveManage = async () => {
    if (!manageTarget) return;
    const payload: Record<string, unknown> = {};
    if (manageExpiry !== "keep") {
      payload.expiresInDays = manageExpiry === "permanent" ? null : Number(manageExpiry);
    }
    if (manageLimit !== "keep") {
      payload.maxDownloads = manageLimit === "unlimited" ? null : Number(manageLimit);
    }
    if (resetCount) payload.resetDownloadCount = true;
    if (regenerate) payload.regeneratePassword = true;
    if (Object.keys(payload).length === 0) {
      toast.error("请选择要修改的内容");
      return;
    }

    setManageBusy(true);
    try {
      const result = await api.patch<{ share: ShareView; code: string | null }>(
        `/api/shares/${manageTarget.id}`,
        payload,
      );
      void mutateMine();
      void mutateSpace();
      if (result.code) {
        setNewCode(result.code);
        setManageTarget(result.share);
        setRegenerate(false);
      } else {
        toast.success("分享设置已更新");
        setManageTarget(null);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新失败");
    } finally {
      setManageBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">分享管理</h2>
        <p className="mt-0.5 text-sm text-muted">
          管理个人分享和团队空间分享。团队空间视图仅空间拥有者和管理员可见。
        </p>
      </div>

      <div className="flex items-center gap-1 border-b border-border">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "mine"}
          onClick={() => setTab("mine")}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
            activeTab === "mine"
              ? "border-primary text-primary"
              : "border-transparent text-muted hover:text-foreground",
          )}
        >
          我的分享
        </button>
        {showSpaceTab ? (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "space"}
            onClick={() => setTab("space")}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              activeTab === "space"
                ? "border-primary text-primary"
                : "border-transparent text-muted hover:text-foreground",
            )}
          >
            团队空间
          </button>
        ) : null}
      </div>

      {activeTab === "space" ? (
        <div className="flex flex-wrap items-center gap-3">
          <SelectMenu
            ariaLabel="选择团队空间"
            value={activeSpaceId}
            options={managedSpaces.map((space) => ({
              value: space.id,
              label: space.name,
            }))}
            onChange={(value) => {
              setSpaceSelection(value);
              setSpacePage(1);
            }}
            className="h-9 w-52"
            disabled={spacesLoading}
          />
          <span className="text-xs text-muted">
            {activeSpace ? `「${activeSpace.name}」` : ""}当前显示 {shares.length} / {activeTotal} 个分享
          </span>
        </div>
      ) : null}

      {activeTab === "space" && spaceError ? (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          {spaceError instanceof Error ? spaceError.message : "加载团队空间分享失败"}
        </div>
      ) : activeTab === "mine" && mineError ? (
        <ErrorState
          title="分享列表加载失败"
          description={mineError instanceof Error ? mineError.message : "请稍后重试"}
          onRetry={() => void mutateMine()}
        />
      ) : isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : shares.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={activeTab === "mine" ? <Share2 className="size-6" /> : <Users className="size-6" />}
            title={activeTab === "mine" ? "还没有创建分享" : "该空间暂无分享"}
            description={
              activeTab === "mine"
                ? "在文件列表中选择文件或文件夹，点击「分享」即可生成链接"
                : "空间内成员创建分享后会显示在这里，便于统一查看和治理"
            }
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">分享内容</th>
                  {activeTab === "mine" ? (
                    <th className="w-32 px-4 py-2.5 text-center font-medium">所属空间</th>
                  ) : (
                    <th className="w-44 px-4 py-2.5 text-center font-medium">分享人</th>
                  )}
                  <th className="w-24 px-4 py-2.5 text-center font-medium">状态</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">提取码</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">过期时间</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">访问 / 下载</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">最近访问</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shares.map((share) => {
                  const meta = STATUS_META[share.status];
                  return (
                    <tr key={share.id} className="hover:bg-surface-muted/50">
                      <td className="px-4 py-3">
                        <Tooltip
                          content={<PathTooltipContent path={share.path ?? share.name} />}
                          multiline
                          align="left"
                          matchWidth
                          fitViewport
                          className="flex w-full min-w-0"
                        >
                          <div className="flex w-full min-w-0 items-center gap-3">
                            <FileIcon
                              name={share.name}
                              kind={share.kind}
                              className="size-5 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-foreground">{share.name}</p>
                              <p className="text-xs text-muted">
                                {share.kind === "file" ? "文件" : "文件夹"}
                              </p>
                            </div>
                          </div>
                        </Tooltip>
                      </td>
                      {activeTab === "mine" ? (
                        <td className="px-4 py-3 text-center text-xs">
                          {share.spaceName ? (
                            <Badge tone="primary">{share.spaceName}</Badge>
                          ) : (
                            <span className="text-muted">个人空间</span>
                          )}
                        </td>
                      ) : (
                        <td className="px-4 py-3 text-center">
                          <Tooltip content={share.ownerEmail}>
                            <span className="block max-w-[10rem] truncate text-sm text-foreground">
                              {share.ownerName || "未知用户"}
                            </span>
                          </Tooltip>
                          <p className="truncate text-xs text-muted">{share.ownerEmail}</p>
                        </td>
                      )}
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
                        {share.viewCount} / {share.downloadCount}
                        {share.maxDownloads ? ` / ${share.maxDownloads}` : " / 不限"}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-muted">
                        {share.lastAccessedAt ? formatDate(share.lastAccessedAt) : "-"}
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
                            onClick={() => openManage(share)}
                          >
                            <Settings2 className="size-3.5" />
                            设置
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted">
            <span>
              第 {activePage} / {totalPages} 页
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={activePage <= 1}
                onClick={() =>
                  activeTab === "mine"
                    ? setMinePage((current) => Math.max(1, current - 1))
                    : setSpacePage((current) => Math.max(1, current - 1))
                }
              >
                上一页
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activePage >= totalPages}
                onClick={() =>
                  activeTab === "mine"
                    ? setMinePage((current) => current + 1)
                    : setSpacePage((current) => current + 1)
                }
              >
                下一页
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-xs text-muted">
        <Link2 className="mt-0.5 size-4 shrink-0" />
        <p>
          分享链接格式为 <code className="rounded bg-surface-muted px-1">/s/&lt;token&gt;</code>
          ，访客输入提取码后即可查看和下载。若原文件已删除或分享已过期，链接会自动失效。团队空间分享仅空间拥有者和管理员可在此统一治理。
        </p>
      </div>

      <Modal
        open={Boolean(manageTarget)}
        onClose={() => setManageTarget(null)}
        title="分享设置"
        description={manageTarget?.name}
        footer={
          newCode ? (
            <Button onClick={() => setManageTarget(null)}>完成</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setManageTarget(null)}>
                取消
              </Button>
              <Button variant="primary" loading={manageBusy} onClick={() => void saveManage()}>
                保存
              </Button>
            </>
          )
        }
      >
        {manageTarget ? (
          <div className="space-y-4">
            {newCode ? (
              <div className="rounded-lg border border-border bg-surface-muted/60 p-3">
                <p className="text-xs text-muted">新提取码（仅显示一次）</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-base font-semibold text-foreground">
                    {newCode}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void copyText(newCode)
                        .then(() => toast.success("提取码已复制"))
                        .catch(() => toast.error("复制失败，请手动复制"));
                    }}
                  >
                    复制
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-foreground">有效期</p>
                  <SelectMenu
                    ariaLabel="分享有效期"
                    value={manageExpiry}
                    onChange={setManageExpiry}
                    options={[
                      { value: "keep", label: "保持不变" },
                      { value: "7", label: "7 天" },
                      { value: "30", label: "30 天" },
                      { value: "90", label: "90 天" },
                      { value: "permanent", label: "永久有效" },
                    ]}
                    className="h-9 w-full"
                  />
                </div>
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-foreground">下载次数上限</p>
                  <SelectMenu
                    ariaLabel="下载次数上限"
                    value={manageLimit}
                    onChange={setManageLimit}
                    options={[
                      { value: "keep", label: "保持不变" },
                      { value: "1", label: "1 次" },
                      { value: "10", label: "10 次" },
                      { value: "100", label: "100 次" },
                      { value: "unlimited", label: "不限次数" },
                    ]}
                    className="h-9 w-full"
                  />
                </div>
                <label className="flex cursor-pointer select-none items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={resetCount}
                    onChange={(event) => setResetCount(event.target.checked)}
                    className="accent-[var(--primary)]"
                  />
                  重置已下载次数
                </label>
                <label className="flex cursor-pointer select-none items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={regenerate}
                    onChange={(event) => setRegenerate(event.target.checked)}
                    className="accent-[var(--primary)]"
                  />
                  重新生成提取码（仅显示一次）
                </label>
              </>
            )}
          </div>
        ) : null}
      </Modal>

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
        <p className="mt-2 text-xs text-muted">
          {confirmDelete && !confirmDelete.isOwner
            ? `该分享由 ${confirmDelete.ownerName} 创建，取消后会通知创建者，链接立即失效。`
            : "取消后该链接立即失效，已发出的链接将无法访问。"}
        </p>
      </Modal>
    </div>
  );
}