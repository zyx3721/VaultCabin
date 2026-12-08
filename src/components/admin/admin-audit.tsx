"use client";

import { Activity, Download, Search, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { ACTION_LABELS, AUDIT_ACTIONS } from "./audit-labels";
import { AuditExportDialog } from "./audit-export-dialog";
import { Button, EmptyState, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import {
  DateRangePicker,
  EMPTY_DATE_TIME_RANGE,
  type DateTimeRange,
} from "@/components/ui/date-range-picker";
import { SelectMenu } from "@/components/ui/select-menu";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate, formatIp } from "@/lib/format";
import type { AuditLogRow } from "@/lib/types";

function prettyMetadata(value: string | null): string {
  if (!value) return "-";
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

export function AdminAudit() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditQuery, setAuditQuery] = useState("");
  const [range, setRange] = useState<DateTimeRange>(EMPTY_DATE_TIME_RANGE);
  const [pageInput, setPageInput] = useState("1");
  const [detail, setDetail] = useState<AuditLogRow | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const auditParams = new URLSearchParams({ page: String(page), pageSize: "20" });
  if (actionFilter) auditParams.set("action", actionFilter);
  if (auditQuery) auditParams.set("q", auditQuery);
  if (range.startDate && range.endDate) {
    const startTime = range.startTime || "00:00";
    const endTime = range.endTime || "23:59";
    auditParams.set("from", new Date(`${range.startDate}T${startTime}:00`).toISOString());
    auditParams.set("to", new Date(`${range.endDate}T${endTime}:59.999`).toISOString());
  }
  const auditKey = `/api/admin/audit?${auditParams.toString()}`;
  const filterParams: Record<string, string> = {};
  if (actionFilter) filterParams.action = actionFilter;
  if (auditQuery) filterParams.q = auditQuery;
  if (range.startDate && range.endDate) {
    const startTime = range.startTime || "00:00";
    const endTime = range.endTime || "23:59";
    filterParams.from = new Date(`${range.startDate}T${startTime}:00`).toISOString();
    filterParams.to = new Date(`${range.endDate}T${endTime}:59.999`).toISOString();
  }
  const filterQuery = new URLSearchParams(filterParams).toString();
  const { data: auditData, isLoading: auditLoading, error: auditError, mutate: mutateAudit } = useSWR<{
    total: number;
    page: number;
    pageSize: number;
    rows: AuditLogRow[];
  }>(auditKey, api.get);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAuditQuery(auditSearch.trim());
      setPage(1);
      setPageInput("1");
    }, 300);
    return () => window.clearTimeout(timer);
  }, [auditSearch]);

  const auditRows = auditData?.rows ?? [];
  const totalPages = auditData ? Math.max(1, Math.ceil(auditData.total / auditData.pageSize)) : 1;

  const goToPage = (next: number) => {
    const clamped = Math.min(totalPages, Math.max(1, Math.floor(next) || 1));
    setPage(clamped);
    setPageInput(String(clamped));
  };

  const clearLogs = async () => {
    setClearing(true);
    try {
      const result = await api.delete<{ deleted: number }>(
        `/api/admin/audit${filterQuery ? `?${filterQuery}` : ""}`,
      );
      toast.success(`已清空 ${result.deleted} 条审计日志`);
      setClearOpen(false);
      setPage(1);
      setPageInput("1");
      await mutateAudit();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清空审计日志失败");
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">操作审计</h2>
        <p className="mt-0.5 text-sm text-muted">
          记录登录、认证、文件、分享和管理操作，可按动作与时间范围检索。
        </p>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="size-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">审计日志</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <input
                value={auditSearch}
                onChange={(event) => setAuditSearch(event.target.value)}
                placeholder="搜索操作者、资源、IP"
                aria-label="搜索审计日志"
                className="h-8 w-44 rounded-lg border border-border bg-surface pl-7 pr-2 text-xs text-foreground placeholder:text-muted/70 focus:border-primary focus:outline-none"
              />
            </div>

            <DateRangePicker
              value={range}
              ariaLabel="审计时间范围"
              onChange={(next) => {
                setRange(next);
                setPage(1);
                setPageInput("1");
              }}
            />

            <SelectMenu
              ariaLabel="动作筛选"
              value={actionFilter}
              onChange={(value) => {
                setActionFilter(value);
                setPage(1);
                setPageInput("1");
              }}
              options={[
                { value: "", label: "全部动作" },
                ...AUDIT_ACTIONS.map((action) => ({
                  value: action,
                  label: ACTION_LABELS[action] ?? action,
                })),
              ]}
              className="h-8 w-40 text-xs"
            />

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExportOpen(true)}
              disabled={!auditData?.total}
            >
              <Download className="size-3.5" />
              导出
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft"
              onClick={() => setClearOpen(true)}
              disabled={!auditData?.total || clearing}
            >
              <Trash2 className="size-3.5" />
              清空
            </Button>
          </div>
        </div>

        {auditLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        ) : auditError ? (
          <div className="p-4">
            <ErrorState onRetry={() => void mutateAudit()} />
          </div>
        ) : auditRows.length === 0 ? (
          <EmptyState
            icon={<Activity className="size-6" />}
            title="暂无审计记录"
            description="用户登录、上传、下载、分享等操作会记录在这里"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="w-40 px-4 py-2.5 text-center font-medium">时间</th>
                  <th className="w-44 px-4 py-2.5 text-center font-medium">操作者</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">动作</th>
                  <th className="px-4 py-2.5 text-center font-medium">资源</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">IP</th>
                  <th className="w-20 px-4 py-2.5 text-center font-medium">详情</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {auditRows.map((row) => (
                  <tr key={row.id} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-2.5 text-center text-xs text-muted">
                      {formatDate(row.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.user ? (
                        <div className="min-w-0 text-center">
                          <p className="truncate text-foreground">{row.user.name}</p>
                          <p className="truncate text-xs text-muted">{row.user.email}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-muted">-</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span className="text-xs text-foreground">
                        {ACTION_LABELS[row.action] ?? row.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center text-xs text-muted">
                      {row.resourceType}
                      {row.resourceId ? (
                        <span className="ml-1 opacity-70">#{row.resourceId.slice(0, 8)}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-center text-xs text-muted">
                      {formatIp(row.ip)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <Button variant="ghost" size="sm" onClick={() => setDetail(row)}>
                        详情
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-xs text-muted">
          <span>共 {auditData?.total ?? 0} 条记录</span>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => goToPage(1)}>
              首页
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
            >
              上一页
            </Button>
            <span className="flex items-center gap-1 tabular-nums">
              第
              <input
                value={pageInput}
                onChange={(event) => setPageInput(event.target.value.replace(/[^\d]/g, ""))}
                onKeyDown={(event) => {
                  if (event.key === "Enter") goToPage(Number(pageInput));
                }}
                onBlur={() => goToPage(Number(pageInput))}
                aria-label="跳转页码"
                className="h-7 w-11 rounded-md border border-border bg-surface px-1 text-center text-xs text-foreground focus:border-primary focus:outline-none"
              />
              / {totalPages} 页
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => goToPage(page + 1)}
            >
              下一页
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => goToPage(totalPages)}
            >
              尾页
            </Button>
          </div>
        </div>
      </section>

      {exportOpen ? (
        <AuditExportDialog
          open
          onClose={() => setExportOpen(false)}
          total={auditData?.total ?? 0}
          filters={filterParams}
        />
      ) : null}

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="清空审计日志"
        footer={
          <>
            <Button variant="secondary" onClick={() => setClearOpen(false)}>
              取消
            </Button>
            <Button variant="danger" loading={clearing} onClick={() => void clearLogs()}>
              确认清空
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定清空当前筛选下的 {auditData?.total ?? 0} 条审计日志吗？
        </p>
        <p className="mt-2 text-xs text-danger">
          清空后不可恢复；操作本身会保留一条清空审计记录。
        </p>
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="审计详情"
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setDetail(null)}>
            关闭
          </Button>
        }
      >
        {detail ? (
          <div className="space-y-3 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <DetailItem label="时间" value={formatDate(detail.createdAt)} />
              <DetailItem
                label="操作者"
                value={detail.user ? `${detail.user.name}（${detail.user.email}）` : "-"}
              />
              <DetailItem label="动作" value={ACTION_LABELS[detail.action] ?? detail.action} />
              <DetailItem label="资源" value={`${detail.resourceType}${detail.resourceId ? ` #${detail.resourceId}` : ""}`} />
              <DetailItem label="IP" value={formatIp(detail.ip)} />
              <DetailItem label="User-Agent" value={detail.userAgent ?? "-"} />
            </div>
            <div>
              <p className="text-xs font-medium text-muted">Metadata</p>
              <pre className="thin-scrollbar mt-1 max-h-64 overflow-auto rounded-lg bg-surface-muted p-3 text-xs text-foreground">
                {prettyMetadata(detail.metadata)}
              </pre>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 break-all text-sm text-foreground">{value}</p>
    </div>
  );
}
