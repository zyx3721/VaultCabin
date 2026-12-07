import Link from "next/link";
import { Cloud } from "lucide-react";

export function AuthPageShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface-muted/40 p-6">
      <div className="w-full max-w-md">
        <Link href="/login" className="mb-8 flex items-center justify-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-white">
            <Cloud className="size-5" />
          </span>
          <span className="text-base font-semibold text-foreground">VaultCabin</span>
        </Link>

        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted">{description}</p>
          {children}
        </div>

        <p className="mt-6 text-center text-xs text-muted">
          VaultCabin · 私有部署文件管理平台
        </p>
      </div>
    </div>
  );
}
