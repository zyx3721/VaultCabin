"use client";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

export type DateTimeRange = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
};

export const EMPTY_DATE_TIME_RANGE: DateTimeRange = {
  startDate: "",
  startTime: "",
  endDate: "",
  endTime: "",
};

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const PANEL_WIDTH = 640;
const PANEL_HEIGHT = 486;

function formatDateValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateValue(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.valueOf()) ? null : date;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatTimeValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 项目内时间范围选择器：双月面板、开始/结束日期与时间、范围高亮、清空/确定。
 * 替代浏览器原生 date/time 控件。
 */
export function DateRangePicker({
  value,
  onChange,
  ariaLabel = "选择时间范围",
  className,
}: {
  value: DateTimeRange;
  onChange: (value: DateTimeRange) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );
  const [draft, setDraft] = useState<DateTimeRange>(value);
  const [activeField, setActiveField] = useState<"start" | "end">("start");
  const [hoverDate, setHoverDate] = useState("");
  const [anchorMonth, setAnchorMonth] = useState(() => {
    const base = parseDateValue(value.startDate) ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const width = Math.min(PANEL_WIDTH, window.innerWidth - 24);
    const showAbove =
      window.innerHeight - rect.bottom - 8 < PANEL_HEIGHT && rect.top > PANEL_HEIGHT + 8;
    const left = Math.max(
      12,
      Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12),
    );

    setPosition({
      top: showAbove ? rect.top - PANEL_HEIGHT - 8 : rect.bottom + 8,
      left,
      width,
    });
    setDraft(value);
    setActiveField("start");
    setHoverDate("");
    const base = parseDateValue(value.startDate) ?? new Date();
    setAnchorMonth(new Date(base.getFullYear(), base.getMonth(), 1));
    setOpen(true);
  };

  const updateDraft = (patch: Partial<DateTimeRange>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const pickDate = (date: Date) => {
    const picked = formatDateValue(date);

    if (activeField === "start" || !draft.startDate || draft.endDate) {
      updateDraft({
        startDate: picked,
        startTime: draft.startTime || "00:00",
        endDate: "",
        endTime: "",
      });
      setActiveField("end");
      setHoverDate("");
      return;
    }

    if (picked < draft.startDate) {
      updateDraft({
        startDate: picked,
        startTime: draft.startTime || "00:00",
        endDate: draft.startDate,
        endTime: draft.endTime || "23:59",
      });
      setHoverDate("");
      return;
    }

    updateDraft({
      endDate: picked,
      endTime: draft.endTime || "23:59",
    });
    setHoverDate("");
  };

  const clear = () => {
    setDraft(EMPTY_DATE_TIME_RANGE);
    onChange(EMPTY_DATE_TIME_RANGE);
    setOpen(false);
  };

  const apply = () => {
    if (!draft.startDate || !draft.endDate) return;
    const normalized =
      draft.startDate > draft.endDate
        ? {
            startDate: draft.endDate,
            startTime: draft.endTime || "00:00",
            endDate: draft.startDate,
            endTime: draft.startTime || "23:59",
          }
        : {
            ...draft,
            startTime: draft.startTime || "00:00",
            endTime: draft.endTime || "23:59",
          };
    onChange(normalized);
    setOpen(false);
  };

  const startLabel = value.startDate
    ? `${value.startDate} ${value.startTime || ""}`.trim()
    : "";
  const endLabel = value.endDate
    ? `${value.endDate} ${value.endTime || ""}`.trim()
    : "";
  const hasValue = Boolean(startLabel || endLabel);
  const complete = Boolean(draft.startDate && draft.endDate);

  const rangeStart = parseDateValue(draft.startDate);
  const rangeEnd = parseDateValue(draft.endDate || (draft.startDate ? hoverDate : ""));
  const selectedDays =
    rangeStart && rangeEnd
      ? Math.abs(Math.round((rangeEnd.getTime() - rangeStart.getTime()) / 86_400_000)) + 1
      : 0;

  const leftMonth = new Date(anchorMonth.getFullYear(), anchorMonth.getMonth(), 1);
  const rightMonth = new Date(anchorMonth.getFullYear(), anchorMonth.getMonth() + 1, 1);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          "inline-flex h-8 min-w-52 items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground transition-colors hover:bg-surface-muted",
          className,
        )}
      >
        <Clock className="size-3.5 shrink-0 text-muted" />
        <span className="grid min-w-0 flex-1 grid-cols-[1fr_auto_1fr] items-center gap-2">
          <span className={cn("truncate text-center", !startLabel && "text-muted")}>
            {startLabel || "开始时间"}
          </span>
          <span className="shrink-0 font-medium">至</span>
          <span className={cn("truncate text-center", !endLabel && "text-muted")}>
            {endLabel || "结束时间"}
          </span>
        </span>
        {hasValue ? (
          <span
            role="button"
            tabIndex={-1}
            aria-label="清空时间范围"
            onClick={(event) => {
              event.stopPropagation();
              clear();
            }}
            className="grid size-5 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted hover:text-foreground"
          >
            <X className="size-3" />
          </span>
        ) : null}
      </button>

      {open && position
        ? createPortal(
            <div
              ref={panelRef}
              role="dialog"
              aria-label={ariaLabel}
              style={{ position: "fixed", top: position.top, left: position.left, width: position.width }}
              className="z-[80] rounded-xl border border-border bg-surface p-3 shadow-xl"
            >
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div className="grid min-w-0 grid-cols-[1fr_88px] gap-1.5">
                  <DateField
                    value={draft.startDate}
                    active={activeField === "start"}
                    onClick={() => setActiveField("start")}
                    ariaLabel="开始日期"
                  />
                  <TimeField
                    value={draft.startTime}
                    onChange={(startTime) => updateDraft({ startTime })}
                    ariaLabel="开始时间"
                  />
                </div>
                <ChevronRight className="size-3.5 shrink-0 self-center text-muted" />
                <div className="grid min-w-0 grid-cols-[1fr_88px] gap-1.5">
                  <DateField
                    value={draft.endDate}
                    active={activeField === "end"}
                    onClick={() => setActiveField("end")}
                    ariaLabel="结束日期"
                  />
                  <TimeField
                    value={draft.endTime}
                    onChange={(endTime) => updateDraft({ endTime })}
                    ariaLabel="结束时间"
                  />
                </div>
              </div>

              <div className="mt-3 flex gap-2">
                <MonthPanel
                  month={leftMonth}
                  start={draft.startDate}
                  end={draft.endDate}
                  hoverDate={hoverDate}
                  onHover={setHoverDate}
                  onPick={pickDate}
                  nav={{
                    prevYear: () =>
                      setAnchorMonth(
                        new Date(anchorMonth.getFullYear() - 1, anchorMonth.getMonth(), 1),
                      ),
                    prevMonth: () =>
                      setAnchorMonth(
                        new Date(anchorMonth.getFullYear(), anchorMonth.getMonth() - 1, 1),
                      ),
                  }}
                />
                <div className="hidden w-px shrink-0 bg-border sm:block" />
                <div className="hidden min-w-0 flex-1 sm:block">
                  <MonthPanel
                    month={rightMonth}
                    start={draft.startDate}
                    end={draft.endDate}
                    hoverDate={hoverDate}
                    onHover={setHoverDate}
                    onPick={pickDate}
                    nav={{
                      nextMonth: () =>
                        setAnchorMonth(
                          new Date(anchorMonth.getFullYear(), anchorMonth.getMonth() + 1, 1),
                        ),
                      nextYear: () =>
                        setAnchorMonth(
                          new Date(anchorMonth.getFullYear() + 1, anchorMonth.getMonth(), 1),
                        ),
                    }}
                  />
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                <button
                  type="button"
                  onClick={clear}
                  disabled={!hasValue}
                  className="rounded-md px-2 py-1 text-xs font-medium text-danger transition-colors hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-45"
                >
                  清空
                </button>
                <span className="hidden text-xs text-muted sm:block">
                  {complete ? `已选 ${selectedDays} 天` : "请选择开始和结束时间"}
                </span>
                <button
                  type="button"
                  onClick={apply}
                  disabled={!complete}
                  className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45"
                >
                  确定
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function DateField({
  value,
  active,
  onClick,
  ariaLabel,
}: {
  value: string;
  active: boolean;
  onClick: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex h-9 min-w-0 items-center justify-between gap-1 rounded-md border px-2 text-xs transition-colors",
        active
          ? "border-primary bg-primary-soft text-primary"
          : "border-border bg-surface text-foreground hover:bg-surface-muted",
      )}
    >
      <span className={cn("truncate", !value && "text-muted")}>{value || "年/月/日"}</span>
      <CalendarDays className="size-3.5 shrink-0 text-muted" />
    </button>
  );
}

function TimeField({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hourRef = useRef<HTMLDivElement>(null);
  const minuteRef = useRef<HTMLDivElement>(null);
  const [hour = "", minute = ""] = value.split(":");

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (hourRef.current) hourRef.current.scrollTop = Math.max(0, Number(hour || 0) * 28 - 56);
    if (minuteRef.current) {
      minuteRef.current.scrollTop = Math.max(0, Number(minute || 0) * 28 - 56);
    }
  }, [open, hour, minute]);

  const pick = (part: "hour" | "minute", next: number) => {
    const padded = String(next).padStart(2, "0");
    onChange(part === "hour" ? `${padded}:${minute || "00"}` : `${hour || "00"}:${padded}`);
  };

  return (
    <div ref={wrapRef} className="relative min-w-0">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex h-9 w-full items-center justify-between gap-1 rounded-md border border-border bg-surface px-2 text-xs text-foreground transition-colors hover:bg-surface-muted"
      >
        <span className={cn("truncate", !value && "text-muted")}>{value || "--:--"}</span>
        <Clock className="size-3.5 shrink-0 text-muted" />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={ariaLabel}
          className="absolute right-0 top-full z-[90] mt-1 rounded-lg border border-border bg-surface p-2 shadow-xl"
        >
          <div className="flex gap-1">
            <TimeColumn label="时" items={24} selected={Number(hour || 0)} listRef={hourRef} onPick={(value) => pick("hour", value)} />
            <TimeColumn label="分" items={60} selected={Number(minute || 0)} listRef={minuteRef} onPick={(value) => pick("minute", value)} />
          </div>
          <button
            type="button"
            onClick={() => onChange(formatTimeValue(new Date()))}
            className="mt-1 w-full rounded-md border-t border-border py-1 text-xs font-medium text-primary hover:bg-surface-muted"
          >
            此刻
          </button>
        </div>
      ) : null}
    </div>
  );
}

function TimeColumn({
  label,
  items,
  selected,
  listRef,
  onPick,
}: {
  label: string;
  items: number;
  selected: number;
  listRef: React.RefObject<HTMLDivElement | null>;
  onPick: (value: number) => void;
}) {
  return (
    <div className="w-14">
      <p className="mb-1 text-center text-[11px] font-medium text-muted">{label}</p>
      <div ref={listRef} className="thin-scrollbar max-h-44 space-y-0.5 overflow-y-auto">
        {Array.from({ length: items }, (_, value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === selected}
            onClick={() => onPick(value)}
            className={cn(
              "grid h-7 w-full place-items-center rounded-md text-xs transition-colors",
              value === selected
                ? "bg-primary font-semibold text-white"
                : "text-foreground hover:bg-surface-muted",
            )}
          >
            {String(value).padStart(2, "0")}
          </button>
        ))}
      </div>
    </div>
  );
}

function MonthPanel({
  month,
  start,
  end,
  hoverDate,
  onHover,
  onPick,
  nav,
}: {
  month: Date;
  start: string;
  end: string;
  hoverDate: string;
  onHover: (value: string) => void;
  onPick: (date: Date) => void;
  nav: {
    prevYear?: () => void;
    prevMonth?: () => void;
    nextMonth?: () => void;
    nextYear?: () => void;
  };
}) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const leading = (firstDay.getDay() + 6) % 7;
  const cells = Array.from(
    { length: 42 },
    (_, index) => new Date(month.getFullYear(), month.getMonth(), index - leading + 1),
  );
  const rangeEnd = end || (start ? hoverDate : "");
  const lower = start && rangeEnd ? (start < rangeEnd ? start : rangeEnd) : "";
  const upper = start && rangeEnd ? (start < rangeEnd ? rangeEnd : start) : "";
  const today = new Date();

  return (
    <div className="min-w-0 flex-1">
      <div className="relative mb-2 flex h-8 items-center justify-center">
        {nav.prevYear || nav.prevMonth ? (
          <div className="absolute left-0 flex items-center gap-0.5">
            {nav.prevYear ? (
              <button
                type="button"
                aria-label="上一年"
                onClick={nav.prevYear}
                className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <ChevronsLeft className="size-4" />
              </button>
            ) : null}
            {nav.prevMonth ? (
              <button
                type="button"
                aria-label="上一个月"
                onClick={nav.prevMonth}
                className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <ChevronLeft className="size-4" />
              </button>
            ) : null}
          </div>
        ) : null}
        <span className="text-sm font-semibold text-foreground">
          {month.getFullYear()} 年 {month.getMonth() + 1} 月
        </span>
        {nav.nextMonth || nav.nextYear ? (
          <div className="absolute right-0 flex items-center gap-0.5">
            {nav.nextMonth ? (
              <button
                type="button"
                aria-label="下一个月"
                onClick={nav.nextMonth}
                className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <ChevronRight className="size-4" />
              </button>
            ) : null}
            {nav.nextYear ? (
              <button
                type="button"
                aria-label="下一年"
                onClick={nav.nextYear}
                className="grid size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
              >
                <ChevronsRight className="size-4" />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
        {WEEKDAYS.map((day) => (
          <span key={day} className="grid h-7 place-items-center font-medium">
            {day}
          </span>
        ))}
        {cells.map((date) => {
          const key = formatDateValue(date);
          const inCurrentMonth = date.getMonth() === month.getMonth();
          const isStart = key === start;
          const isEnd = key === end;
          const inRange = Boolean(lower && upper && key > lower && key < upper);
          const isToday = sameDay(date, today);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isStart || isEnd}
              onClick={() => onPick(date)}
              onMouseEnter={() => onHover(key)}
              onFocus={() => onHover(key)}
              className={cn(
                "grid h-8 place-items-center rounded-md text-xs transition-colors",
                isStart || isEnd
                  ? "bg-primary font-semibold text-white shadow-sm"
                  : inRange
                    ? "bg-primary-soft text-primary"
                    : inCurrentMonth
                      ? "text-foreground hover:bg-surface-muted"
                      : "text-muted/60 hover:bg-surface-muted",
                isToday && !isStart && !isEnd ? "ring-1 ring-inset ring-primary/40" : "",
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
