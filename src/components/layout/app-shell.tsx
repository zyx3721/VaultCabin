"use client";

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  FileText,
  Folder,
  FolderKanban,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Settings,
  Share2,
  Shield,
  Star,
  Sun,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatBytes, quotaPercent } from "@/lib/format";
import type { FavoriteItem, SessionUser } from "@/lib/types";
import { NotificationCenter } from "@/components/notifications/notification-center";
import { ThemeProvider, useTheme } from "@/components/theme/theme-provider";
import { IconButton } from "@/components/ui";
import { Tooltip } from "@/components/ui/tooltip";
import { ToastProvider } from "@/components/ui/toast";
import { UploadProvider } from "@/components/upload/upload-manager";

const NAV_ITEMS = [
  { href: "/", label: "我的文件", icon: HardDrive },
  { href: "/favorites", label: "收藏", icon: Star },
  { href: "/recent", label: "最近访问", icon: Clock },
  { href: "/spaces", label: "团队空间", icon: Users },
  { href: "/shares", label: "分享管理", icon: Share2 },
  { href: "/trash", label: "回收站", icon: Trash2 },
  { href: "/settings", label: "设置", icon: Settings },
];

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "概览", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "用户管理", icon: Users },
  { href: "/admin/spaces", label: "空间管理", icon: FolderKanban },
  { href: "/admin/shares", label: "分享管理", icon: Share2 },
  { href: "/admin/audit", label: "操作审计", icon: ScrollText },
  { href: "/admin/auth", label: "认证配置", icon: KeyRound },
];

const PAGE_TITLES: Record<string, string> = {
  "/": "我的文件",
  "/favorites": "收藏",
  "/recent": "最近访问",
  "/spaces": "团队空间",
  "/shares": "分享管理",
  "/trash": "回收站",
  "/settings": "设置",
  "/admin": "管理概览",
  "/admin/users": "用户管理",
  "/admin/spaces": "团队空间管理",
  "/admin/shares": "分享管理",
  "/admin/audit": "操作审计",
  "/admin/auth": "认证配置",
};

export function AppShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <UploadProvider>
          <ShellLayout user={user}>{children}</ShellLayout>
        </UploadProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

function ShellLayout({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const { data: stats, mutate: mutateStats } = useSWR<{
    usedBytes: number;
    quotaBytes: number;
  }>("/api/stats", api.get, { revalidateOnFocus: true });
  const { data: favoriteData, mutate: mutateFavorites } = useSWR<{
    items: FavoriteItem[];
  }>("/api/favorites", api.get, { revalidateOnFocus: false });
  const quickFavorites = (favoriteData?.items ?? []).slice(0, 4);
  const favoriteHref = (item: FavoriteItem) => {
    if (item.kind === "file") return `/favorites?preview=${encodeURIComponent(item.id)}`;
    const params = new URLSearchParams();
    if (item.spaceId) params.set("space", item.spaceId);
    params.set("folder", item.id);
    return `/?${params.toString()}`;
  };

  const usedPercent = stats ? quotaPercent(stats.usedBytes, stats.quotaBytes) : 0;

  useEffect(() => {
    const refreshStats = () => void mutateStats();
    const favoriteHandler = () => void mutateFavorites();
    window.addEventListener("vaultcabin:uploaded", refreshStats);
    window.addEventListener("vaultcabin:storage-changed", refreshStats);
    window.addEventListener("vaultcabin:favorites-changed", favoriteHandler);
    return () => {
      window.removeEventListener("vaultcabin:uploaded", refreshStats);
      window.removeEventListener("vaultcabin:storage-changed", refreshStats);
      window.removeEventListener("vaultcabin:favorites-changed", favoriteHandler);
    };
  }, [mutateFavorites, mutateStats]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      if (detail?.id !== user.id) return;
      void mutateStats();
      router.refresh();
    };
    window.addEventListener("vaultcabin:user-updated", handler);
    return () => window.removeEventListener("vaultcabin:user-updated", handler);
  }, [mutateStats, router, user.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  const logout = async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const isAdminArea = pathname === "/admin" || pathname.startsWith("/admin/");
  const pageTitle = PAGE_TITLES[pathname] ?? (isAdminArea ? "管理后台" : "VaultCabin");

  const renderNavigation = (collapsed: boolean) => (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-4" aria-label="主导航">
      {isAdminArea && user.role === "admin" && !collapsed ? (
        <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
          管理后台
        </p>
      ) : null}

      {(isAdminArea && user.role === "admin" ? ADMIN_NAV_ITEMS : NAV_ITEMS).map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/"
            : "exact" in item && item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        const link = (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              setDrawerOpen(false);
              setMenuOpen(false);
            }}
            className={cn(
              "flex w-full items-center rounded-lg text-sm font-medium transition-colors",
              collapsed ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2.5",
              active
                ? "bg-primary-soft text-primary"
                : "text-muted hover:bg-surface-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4.5 shrink-0" />
            {collapsed ? null : <span>{item.label}</span>}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href} content={item.label} side="right" className="w-full">
            {link}
          </Tooltip>
        ) : (
          link
        );
      })}

      {isAdminArea && user.role === "admin" ? (
        <div className="mt-auto border-t border-border pt-3">
          {collapsed ? (
            <Tooltip content="返回我的文件" side="right" className="w-full">
              <Link
                href="/"
                onClick={() => {
                  setDrawerOpen(false);
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-center rounded-lg px-0 py-2.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <HardDrive className="size-4.5 shrink-0" />
              </Link>
            </Tooltip>
          ) : (
            <Link
              href="/"
              onClick={() => {
                setDrawerOpen(false);
                setMenuOpen(false);
              }}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              <HardDrive className="size-4.5 shrink-0" />
              <span>返回我的文件</span>
            </Link>
          )}
        </div>
      ) : null}
    </nav>
  );

  const renderSidebar = (collapsed: boolean) => (
    <>
      <div
        className={cn(
          "flex h-14 items-center border-b border-border",
          collapsed ? "justify-center px-0" : "gap-2.5 px-5",
        )}
      >
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-white">
          <Cloud className="size-4.5" />
        </div>
        {collapsed ? null : (
          <div className="leading-tight">
            <p className="text-sm font-semibold text-foreground">VaultCabin</p>
            <p className="text-[11px] text-muted">私有文件舱</p>
          </div>
        )}
      </div>
      {renderNavigation(collapsed)}

      {!collapsed && !isAdminArea ? (
        <div className="border-t border-border px-3 py-3">
          <div className="flex items-center justify-between px-2">
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
              <Star className="size-3.5" />
              常用收藏
            </span>
            <Link
              href="/favorites"
              className="text-[11px] text-primary transition-colors hover:text-primary-hover"
            >
              全部
            </Link>
          </div>
          {quickFavorites.length > 0 ? (
            <div className="mt-1.5 space-y-0.5">
              {quickFavorites.map((item) => (
                <Tooltip key={`${item.kind}-${item.id}`} content={item.name} className="w-full">
                  <Link
                    href={favoriteHref(item)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                  >
                    {item.kind === "folder" ? (
                      <Folder className="size-3.5 shrink-0 text-primary" />
                    ) : (
                      <FileText className="size-3.5 shrink-0 text-blue-500" />
                    )}
                    <span className="truncate">{item.name}</span>
                  </Link>
                </Tooltip>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 px-2 text-[11px] leading-relaxed text-muted">
              收藏文件后可在这里快速访问
            </p>
          )}
        </div>
      ) : null}

      {stats && !collapsed ? (
        <div className="border-t border-border px-4 py-3">
          <div className="flex items-center justify-between text-[11px] text-muted">
            <span>存储空间</span>
            <span className="tabular-nums">
              {formatBytes(stats.usedBytes)} / {formatBytes(stats.quotaBytes)}
            </span>
          </div>
          <div
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-valuenow={usedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="存储空间使用率"
          >
            <div
              className={cn(
                "h-full rounded-full",
                usedPercent >= 90 ? "bg-danger" : usedPercent >= 75 ? "bg-warning" : "bg-primary",
              )}
              style={{ width: `${Math.max(2, usedPercent)}%` }}
            />
          </div>
        </div>
      ) : null}

      <div
        className={cn(
          "border-t border-border p-3",
          collapsed && "flex flex-col items-center gap-2",
        )}
      >
        {collapsed ? (
          <>
            <Tooltip content={`${user.name} · ${user.email}`} side="right">
              <div className="flex size-8 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
            </Tooltip>
            <Tooltip content="退出登录" side="right">
              <button
                type="button"
                onClick={logout}
                aria-label="退出登录"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <LogOut className="size-4" />
              </button>
            </Tooltip>
          </>
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
            <Tooltip content="退出登录">
              <button
                type="button"
                onClick={logout}
                aria-label="退出登录"
                className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <LogOut className="size-4" />
              </button>
            </Tooltip>
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside
        className={cn(
          "relative hidden h-full shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 lg:flex",
          sidebarCollapsed ? "w-[72px]" : "w-60",
        )}
      >
        {renderSidebar(sidebarCollapsed)}
        <div className="absolute -right-3 top-1/2 z-20 -translate-y-1/2">
          <Tooltip content={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"} side="right">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((value) => !value)}
              aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
              className="flex size-6 items-center justify-center rounded-full border border-border bg-surface text-muted shadow-sm transition-colors hover:bg-surface-muted hover:text-foreground"
            >
              {sidebarCollapsed ? (
                <ChevronRight className="size-3.5" />
              ) : (
                <ChevronLeft className="size-3.5" />
              )}
            </button>
          </Tooltip>
        </div>
      </aside>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="导航菜单"
        >
          <button
            type="button"
            aria-label="关闭导航"
            className="absolute inset-0 bg-[var(--overlay)]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-64 flex-col bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-border pr-2">
              <div className="flex-1">{renderSidebar(false)}</div>
            </div>
            <button
              type="button"
              aria-label="关闭导航"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-2 top-3 rounded-lg p-2 text-muted hover:bg-surface-muted"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="rounded-lg p-2 text-muted hover:bg-surface-muted lg:hidden"
              aria-label="打开导航菜单"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu className="size-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-foreground">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-1.5">
            <IconButton
              label={resolvedTheme === "dark" ? "切换到浅色模式" : "切换到深色模式"}
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            >
              {resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </IconButton>

            <NotificationCenter />

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground transition-colors hover:bg-surface-muted"
              >
                <span className="flex size-7 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-32 truncate sm:block">{user.name}</span>
                <ChevronDown
                  className={cn(
                    "size-4 text-muted transition-transform duration-200",
                    menuOpen && "rotate-180",
                  )}
                />
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-48 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg"
                >
                  <div className="border-b border-border px-3 py-2">
                    <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                    <p className="truncate text-xs text-muted">{user.email}</p>
                  </div>
                  {user.role === "admin" ? (
                    <Link
                      href="/admin"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-surface-muted"
                    >
                      <Shield className="size-4 text-muted" />
                      管理后台
                    </Link>
                  ) : null}
                  <Link
                    href="/settings"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-surface-muted"
                  >
                    <Settings className="size-4 text-muted" />
                    账号管理
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={logout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft"
                  >
                    <LogOut className="size-4" />
                    退出登录
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
