"use client";

import { Plus, Search, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { UserDialog } from "./user-dialog";
import { Badge, Button, EmptyState, Input, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatBytes, formatDate, quotaPercent } from "@/lib/format";
import type { AdminUser } from "@/lib/types";

type DialogState = { mode: "create" } | { mode: "edit"; user: AdminUser } | null;

const AUTH_PROVIDER_LABELS: Record<string, string> = {
  ldap: "LDAP",
  wecom: "企业微信",
};

function authProviderLabel(providers: string[]): string {
  if (providers.length === 0) return "本地账号";
  return providers.map((provider) => AUTH_PROVIDER_LABELS[provider] ?? provider).join(" / ");
}

export function AdminUsers() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const {
    data,
    isLoading,
    error,
    mutate,
  } = useSWR<{ users: AdminUser[]; total: number; page: number; pageSize: number }>(
    `/api/admin/users?page=${page}&pageSize=20${query ? `&q=${encodeURIComponent(query)}` : ""}`,
    api.get,
  );
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const users = data?.users ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (data?.pageSize ?? 20)));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/admin/users/${deleteTarget.id}`);
      toast.success(`用户「${deleteTarget.name}」已删除`);
      setDeleteTarget(null);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">用户管理</h2>
          <p className="mt-0.5 text-sm text-muted">
            创建账号、分配角色与配额；登录支持用户名或邮箱。
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setDialog({ mode: "create" })}>
          <Plus className="size-4" />
          新建用户
        </Button>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">账号列表</h3>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                placeholder="搜索用户名、邮箱或姓名"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-8 w-56 pl-8 text-xs"
                aria-label="搜索用户"
              />
            </div>
            <span className="text-xs text-muted">共 {total} 个账号</span>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-4">
            <ErrorState onRetry={() => void mutate()} />
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={<Users className="size-6" />}
            title="暂无用户"
            description="点击右上角新建用户开始配置账号"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-fixed text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="w-[10%] px-2 py-2.5 text-center font-medium">用户名</th>
                  <th className="w-[20%] px-2 py-2.5 text-center font-medium">用户</th>
                  <th className="w-[10%] px-2 py-2.5 text-center font-medium">角色</th>
                  <th className="w-[24%] px-2 py-2.5 text-center font-medium">存储用量</th>
                  <th className="w-[9%] px-2 py-2.5 text-center font-medium">状态</th>
                  <th className="w-[13%] px-2 py-2.5 text-center font-medium">创建时间</th>
                  <th className="w-[16%] px-2 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((user) => {
                  const percent = quotaPercent(user.usedBytes, user.quotaBytes);
                  const [createdDate, createdTime] = formatDate(user.createdAt).split(" ");
                  return (
                    <tr key={user.id} className="hover:bg-surface-muted/50">
                      <td className="truncate px-2 py-3 text-center text-sm text-foreground">
                        {user.username ?? <span className="text-muted">-</span>}
                      </td>
                      <td className="px-2 py-3 text-center">
                        <p className="truncate font-medium text-foreground">{user.name}</p>
                        <p className="truncate text-xs text-muted">{user.email}</p>
                        <p className="truncate text-[11px] text-muted">
                          {authProviderLabel(user.authProviders)}
                        </p>
                      </td>
                      <td className="px-2 py-3 text-center">
                        <Badge tone={user.role === "admin" ? "primary" : "neutral"}>
                          {user.role === "admin" ? "管理员" : "用户"}
                        </Badge>
                      </td>
                      <td className="px-2 py-3 text-center">
                        <div className="space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                            <div
                              className={
                                percent >= 90
                                  ? "h-full bg-danger"
                                  : percent >= 75
                                    ? "h-full bg-warning"
                                    : "h-full bg-primary"
                              }
                              style={{ width: `${Math.max(2, percent)}%` }}
                            />
                          </div>
                          <span className="block text-[11px] tabular-nums text-muted">
                            {formatBytes(user.usedBytes)} / {formatBytes(user.quotaBytes)}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-3 text-center">
                        <Badge tone={user.status === "active" ? "success" : "danger"}>
                          {user.status === "active" ? "正常" : "已禁用"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-center text-xs text-muted">
                        {createdDate}
                        {createdTime ? (
                          <span className="hidden xl:inline"> {createdTime}</span>
                        ) : null}
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex justify-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDialog({ mode: "edit", user })}
                          >
                            编辑
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-danger hover:bg-danger-soft"
                            onClick={() => setDeleteTarget(user)}
                          >
                            <Trash2 className="size-3.5" />
                            删除
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted">
          <span>
            第 {data?.page ?? page} / {totalPages} 页
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              上一页
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => current + 1)}
            >
              下一页
            </Button>
          </div>
        </div>
      </section>

      {dialog ? (
        <UserDialog
          key={dialog.mode === "create" ? "create" : dialog.user.id}
          state={dialog}
          onClose={() => setDialog(null)}
          onSaved={() => void mutate()}
        />
      ) : null}

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="删除用户"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button variant="danger" onClick={() => void remove()} loading={deleting}>
              永久删除
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定要删除用户「{deleteTarget?.name}」（{deleteTarget?.email}）吗？
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
          <li>个人空间的文件与文件夹将被永久删除，物理文件无其他引用后释放</li>
          <li>该用户在团队空间中创建的内容会保留，并转移给空间拥有者</li>
          <li>该用户的分享、收藏、通知与成员关系将一并清除</li>
          <li>拥有团队空间的用户需先在「空间管理」中转让或删除空间</li>
        </ul>
      </Modal>
    </div>
  );
}
