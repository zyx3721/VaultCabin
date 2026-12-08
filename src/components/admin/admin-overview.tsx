"use client";

import {
  ArrowRight,
  Download,
  Eye,
  FileText,
  FolderTree,
  HardDrive,
  KeyRound,
  Share2,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import useSWR from "swr";
import { Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import type { Overview } from "@/lib/types";

export function AdminOverview() {
  const { data: overview, isLoading, error, mutate } = useSWR<Overview>(
    "/api/admin/overview",
    api.get,
  );

  if (error) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold text-foreground">管理后台</h2>
          <p className="mt-0.5 text-sm text-muted">
            系统概览、用户与配额、操作审计和认证方式配置。
          </p>
        </div>
        <ErrorState onRetry={() => void mutate()} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">管理后台</h2>
        <p className="mt-0.5 text-sm text-muted">
          系统概览、用户与配额、操作审计和认证方式配置。
        </p>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {isLoading || !overview ? (
          Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))
        ) : (
          <>
            <StatCard icon={<Users className="size-4" />} label="用户总数" value={overview.userCount} />
            <StatCard icon={<FileText className="size-4" />} label="文件总数" value={overview.fileCount} />
            <StatCard icon={<FolderTree className="size-4" />} label="文件夹" value={overview.folderCount} />
            <StatCard
              icon={<HardDrive className="size-4" />}
              label="物理占用"
              value={formatBytes(overview.physicalBytes)}
            />
            <StatCard icon={<Share2 className="size-4" />} label="分享链接" value={overview.shareCount} />
          </>
        )}
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        {isLoading || !overview ? (
          <>
            <Skeleton className="h-[23rem] w-full" />
            <Skeleton className="h-[23rem] w-full" />
          </>
        ) : (
          <>
            <TrendCard
              title="最近 7 天访问量"
              description="通过分享链接打开页面的次数"
              total={overview.shareVisits7d}
              values={overview.shareTrend.map((point) => point.visits)}
              labels={overview.shareTrend.map((point) => point.label)}
              color="var(--primary)"
              metricLabel="访问量"
              icon={<Eye className="size-4" />}
            />
            <TrendCard
              title="最近 7 天下载量"
              description="从分享链接下载文件的次数"
              total={overview.shareDownloads7d}
              values={overview.shareTrend.map((point) => point.downloads)}
              labels={overview.shareTrend.map((point) => point.label)}
              color="var(--success)"
              metricLabel="下载量"
              icon={<Download className="size-4" />}
            />
          </>
        )}
      </section>

      <section className="grid gap-3 md:grid-cols-3">
        <QuickLink
          href="/admin/users"
          icon={<Users className="size-5" />}
          title="用户管理"
          description="创建账号、分配角色与配额、重置密码"
        />
        <QuickLink
          href="/admin/audit"
          icon={<ShieldCheck className="size-5" />}
          title="操作审计"
          description="按动作、操作者与时间范围检索审计记录"
        />
        <QuickLink
          href="/admin/auth"
          icon={<KeyRound className="size-5" />}
          title="认证配置"
          description="AD/LDAP、企业微信扫码与密码找回邮件"
        />
      </section>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    <div className="group rounded-xl border border-border bg-surface p-4 transition-all duration-300 ease-out hover:-translate-y-1 hover:border-primary/60 hover:shadow-[0_10px_28px_-14px_rgba(37,99,235,0.55)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="flex items-center gap-2 text-muted">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary-soft text-primary transition-colors duration-300 group-hover:bg-primary group-hover:text-white">
          {icon}
        </span>
        <span className="text-xs">{label}</span>
      </div>
      <p className="mt-2 text-xl font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function TrendCard({
  title,
  description,
  total,
  values,
  labels,
  color,
  metricLabel,
  icon,
}: {
  title: string;
  description: string;
  total: number;
  values: number[];
  labels: string[];
  color: string;
  metricLabel: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="min-h-[22rem] rounded-xl border border-border bg-surface p-5 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_10px_28px_-16px_rgba(37,99,235,0.4)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary-soft text-primary">
              {icon}
            </span>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          </div>
          <p className="mt-1.5 text-xs text-muted">{description}</p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold tabular-nums text-foreground">{total}</p>
          <p className="text-[11px] text-muted">近 7 天合计（次）</p>
        </div>
      </div>

      <TrendChart
        values={values}
        labels={labels}
        color={color}
        title={title}
        metricLabel={metricLabel}
      />

      <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[10px] text-muted">
        {labels.map((label, index) => (
          <span key={`${label}-${index}`} className="truncate">
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function TrendChart({
  values,
  labels,
  color,
  title,
  metricLabel,
}: {
  values: number[];
  labels: string[];
  color: string;
  title: string;
  metricLabel: string;
}) {
  const gradientId = `trend-${useId().replace(/:/g, "")}`;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const width = 420;
  const height = 200;
  const paddingX = 10;
  const paddingY = 12;
  const count = Math.max(values.length, 1);
  const max = Math.max(1, ...values);
  const stepX = count > 1 ? (width - paddingX * 2) / (count - 1) : 0;
  const points = values.map((value, index) => {
    const x = paddingX + index * stepX;
    const y = height - paddingY - (Math.max(0, value) / max) * (height - paddingY * 2);
    return [x, y] as const;
  });

  const linePath = points
    .map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(" ");
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1][0].toFixed(2)} ${height - paddingY} L ${points[0][0].toFixed(2)} ${height - paddingY} Z`
      : "";
  const yTicks = Array.from({ length: 5 }, (_, index) =>
    Math.round((max * (4 - index)) / 4),
  );
  const activePoint = hoverIndex === null ? null : points[hoverIndex] ?? null;
  const tooltipLeft =
    activePoint === null ? 0 : (activePoint[0] / width) * 100;

  return (
    <div className="mt-4 flex gap-2">
      <div
        className="flex h-[200px] w-7 shrink-0 flex-col justify-between pb-1 text-right text-[10px] tabular-nums text-muted"
        aria-hidden="true"
      >
        {yTicks.map((tick, index) => (
          <span key={`${tick}-${index}`}>{tick}</span>
        ))}
      </div>
      <div className="relative min-w-0 flex-1" onMouseLeave={() => setHoverIndex(null)}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[200px] w-full overflow-visible"
          preserveAspectRatio="none"
          role="img"
          aria-label={`${title}趋势：${labels
            .map((label, index) => `${label} ${values[index] ?? 0}`)
            .join("，")}`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <line
              key={ratio}
              x1={paddingX}
              x2={width - paddingX}
              y1={paddingY + (height - paddingY * 2) * ratio}
              y2={paddingY + (height - paddingY * 2) * ratio}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray="4 6"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}
          {linePath ? (
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {activePoint ? (
            <line
              x1={activePoint[0]}
              x2={activePoint[0]}
              y1={paddingY}
              y2={height - paddingY}
              stroke="var(--border-strong)"
              strokeWidth="1"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {points.map(([x, y], index) => (
            <circle
              key={`${x}-${index}`}
              cx={x}
              cy={y}
              r={hoverIndex === index ? 4 : 2.6}
              fill={color}
              stroke="var(--surface)"
              strokeWidth="1.2"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {values.map((_, index) => (
            <rect
              key={`hit-${index}`}
              x={(index / count) * width}
              y={0}
              width={width / count}
              height={height}
              fill="transparent"
              onMouseEnter={() => setHoverIndex(index)}
            />
          ))}
        </svg>
        {hoverIndex !== null && activePoint ? (
          <div
            className="pointer-events-none absolute top-1 z-10 min-w-28 rounded-lg border border-border bg-surface px-3 py-2 shadow-lg"
            style={{
              left: `clamp(3.5rem, ${tooltipLeft}%, calc(100% - 3.5rem))`,
              transform: "translateX(-50%)",
            }}
          >
            <p className="text-[11px] font-medium text-muted">{labels[hoverIndex]}</p>
            <div className="mt-1 flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <span
                  className="size-2 rounded-full"
                  style={{ backgroundColor: color }}
                />
                {metricLabel}
              </span>
              <strong className="text-sm tabular-nums text-foreground">
                {values[hoverIndex] ?? 0}
              </strong>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function QuickLink({
  href,
  icon,
  title,
  description,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group flex items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/40 hover:bg-surface-muted/40"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm font-semibold text-foreground">
          {title}
          <ArrowRight className="size-3.5 text-muted transition-transform group-hover:translate-x-0.5" />
        </span>
        <span className="mt-1 block text-xs leading-relaxed text-muted">{description}</span>
      </span>
    </Link>
  );
}
