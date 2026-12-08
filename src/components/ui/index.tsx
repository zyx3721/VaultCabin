"use client";

import { Eye, EyeOff, X } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { SelectMenu, type SelectOption } from "./select-menu";
import { Tooltip } from "./tooltip";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover disabled:hover:bg-primary shadow-sm",
  secondary:
    "bg-surface text-foreground border border-border hover:bg-surface-muted disabled:hover:bg-surface",
  ghost: "bg-transparent text-foreground hover:bg-surface-muted",
  danger: "bg-danger text-white hover:bg-danger-hover disabled:hover:bg-danger shadow-sm",
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
};

export function Button({
  className,
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  children,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center whitespace-nowrap rounded-lg font-medium transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50",
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...props}
    >
      {loading ? <Spinner className="size-4" /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  className,
  label,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          "inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors",
          "hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cn("animate-spin", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Input({
  label,
  requiredMark = false,
  error,
  hint,
  className,
  id,
  rightSlot,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label?: React.ReactNode;
  requiredMark?: boolean;
  error?: string;
  hint?: string;
  rightSlot?: React.ReactNode;
}) {
  const inputId = id ?? props.name;
  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
          {label}
          {requiredMark ? <span className="ml-0.5 text-danger">*</span> : null}
        </label>
      ) : null}
      <div className="relative">
        <input
          id={inputId}
          className={cn(
            "h-10 w-full rounded-lg border bg-surface px-3 text-sm text-foreground placeholder:text-muted/70",
            "border-border focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20",
            "disabled:cursor-not-allowed disabled:opacity-60",
            error ? "border-danger" : "",
            rightSlot ? "pr-10" : "",
            className,
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          {...props}
        />
        {rightSlot ? <div className="absolute right-1 top-1">{rightSlot}</div> : null}
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function PasswordInput(
  props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "rightSlot"> & {
    label?: React.ReactNode;
    requiredMark?: boolean;
    error?: string;
    hint?: string;
  },
) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      {...props}
      type={visible ? "text" : "password"}
      rightSlot={
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? "隐藏密码" : "显示密码"}
          className="rounded-md p-1.5 text-muted hover:bg-surface-muted hover:text-foreground"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      }
    />
  );
}

export function Select({
  label,
  requiredMark = false,
  error,
  className,
  options,
  value,
  onChange,
  disabled,
  placeholder,
}: {
  label?: string;
  requiredMark?: boolean;
  error?: string;
  className?: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label ? (
        <span className="block text-sm font-medium text-foreground">
          {label}
          {requiredMark ? <span className="ml-0.5 text-danger">*</span> : null}
        </span>
      ) : null}
      <SelectMenu
        value={value}
        options={options}
        onChange={onChange}
        ariaLabel={label ?? "选择"}
        className={cn("h-10 w-full", error ? "border-danger" : "", className)}
        disabled={disabled}
        placeholder={placeholder}
      />
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  actions,
  size = "md",
  maximized = false,
  bodyClassName,
  closeOnEscape = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  actions?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  maximized?: boolean;
  bodyClassName?: string;
  closeOnEscape?: boolean;
}) {
  useEffect(() => {
    if (!open || !closeOnEscape) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, onClose, closeOnEscape]);

  if (!open || typeof document === "undefined") return null;

  const width = {
    sm: "max-w-sm",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
  }[size];

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center",
        maximized ? "p-2 sm:p-4" : "p-4",
      )}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="关闭对话框"
        className="absolute inset-0 cursor-default bg-[var(--overlay)]"
        onClick={onClose}
      />
      <div
        className={cn(
          "animate-modal-pop relative flex w-full flex-col rounded-2xl border border-border bg-surface shadow-xl",
          maximized
            ? "h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-2rem)]"
            : "max-h-[90dvh]",
          maximized ? "max-w-none" : width,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-foreground">{title}</h2>
            {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {actions}
            <IconButton label="关闭" onClick={onClose} className="-mr-1 -mt-1">
              <X className="size-4" />
            </IconButton>
          </div>
        </div>
        <div
          className={cn(
            "thin-scrollbar min-h-0 flex-1 px-5 py-4",
            bodyClassName ?? "overflow-y-auto",
          )}
        >
          {children}
        </div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-surface-muted text-muted">
        {icon}
      </div>
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "primary" | "success" | "danger" | "warning";
  children: React.ReactNode;
}) {
  const tones = {
    neutral: "bg-surface-muted text-muted",
    primary: "bg-primary-soft text-primary",
    success: "bg-success-soft text-success",
    danger: "bg-danger-soft text-danger",
    warning: "bg-warning-soft text-warning",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-surface-muted", className)} />;
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-primary" : "bg-border",
      )}
    >
      <span
        className={cn(
          "inline-block size-5 transform rounded-full bg-white shadow transition-transform",
          checked ? "translate-x-5" : "translate-x-0.5",
        )}
      />
    </button>
  );
}
