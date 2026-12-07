"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";

const HEADING_OPTIONS = [
  { level: 1, label: "一级标题", short: "H1" },
  { level: 2, label: "二级标题", short: "H2" },
  { level: 3, label: "三级标题", short: "H3" },
  { level: 4, label: "四级标题", short: "H4" },
  { level: 5, label: "五级标题", short: "H5" },
  { level: 6, label: "六级标题", short: "H6" },
] as const;

export function EditorTool({
  label,
  onClick,
  children,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        onMouseDown={(event) => event.preventDefault()}
        disabled={disabled}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function HeadingMenu({ onSelect }: { onSelect: (level: 1 | 2 | 3 | 4 | 5 | 6) => void }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }

    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const menuWidth = 84;
    const menuHeight = HEADING_OPTIONS.length * 32 + 8;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow < menuHeight + 8 ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - menuWidth - 8);

    setPosition({ top, left });
    setOpen(true);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="标题格式"
        aria-haspopup="listbox"
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggle}
        className="inline-flex h-8 items-center gap-0.5 rounded-md px-1.5 text-xs font-semibold text-muted transition-colors hover:bg-surface hover:text-foreground"
      >
        H
        <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
      </button>

      {open && position
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-label="标题格式"
              style={{
                position: "fixed",
                top: position.top,
                left: position.left,
                width: 84,
                zIndex: 80,
              }}
              className="rounded-xl border border-border bg-surface py-1 shadow-lg"
            >
              {HEADING_OPTIONS.map((option) => (
                <Tooltip
                  key={option.level}
                  content={option.label}
                  side="right"
                  align="left"
                  className="w-full"
                >
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onSelect(option.level);
                      setOpen(false);
                    }}
                    className="flex h-8 w-full items-center justify-center rounded-md text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted"
                  >
                    {option.short}
                  </button>
                </Tooltip>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function ToolDivider() {
  return <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />;
}
