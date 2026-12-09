"use client";

import { Check, ChevronDown, Trash2, UserPlus, Users, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import useSWR from "swr";
import {
  Badge,
  Button,
  Input,
  Modal,
  Skeleton,
} from "@/components/ui";
import { Pagination } from "@/components/ui/pagination";
import { SelectMenu } from "@/components/ui/select-menu";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  isSpaceManageRole,
  SPACE_MEMBER_ROLE_OPTIONS,
  SPACE_ROLE_LABEL,
  type SpaceRole,
} from "@/lib/spaces";
import type {
  SpaceMemberCandidateView,
  SpaceMemberView,
  SpaceView,
} from "@/lib/types";

type MembersResponse = {
  myRole: SpaceRole;
  owner: SpaceMemberView | null;
  members: SpaceMemberView[];
  total: number;
  page: number;
  pageSize: number;
};

type MemberRole = "admin" | "editor" | "viewer";

export function MembersDialog({
  space,
  onClose,
}: {
  space: SpaceView;
  onClose: () => void;
}) {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const { data, isLoading, mutate } = useSWR<MembersResponse>(
    `/api/spaces/${space.id}/members?page=${page}&pageSize=10`,
    api.get,
  );
  const [email, setEmail] = useState("");
  const [selected, setSelected] = useState<SpaceMemberCandidateView[]>([]);
  const [role, setRole] = useState<MemberRole>("viewer");
  const [inviting, setInviting] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [candidateOpen, setCandidateOpen] = useState(false);
  const [activeCandidate, setActiveCandidate] = useState(-1);
  const [searchTerm, setSearchTerm] = useState("");
  const suggestionRef = useRef<HTMLDivElement>(null);

  const myRole = data?.myRole ?? space.role;
  const canManage = isSpaceManageRole(myRole);
  const owner = data?.owner ?? null;
  const members = data?.members ?? [];
  const displayMembers = owner ? [owner, ...members] : members;
  const totalMembers = (data?.total ?? 0) + (owner ? 1 : 0);
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 10)));

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(email.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [email]);

  const { data: candidateData, isLoading: candidatesLoading } = useSWR<{
    users: SpaceMemberCandidateView[];
  }>(
    canManage && candidateOpen
      ? `/api/spaces/${space.id}/members/candidates?query=${encodeURIComponent(searchTerm)}`
      : null,
    api.get,
  );
  const candidates = candidateData?.users ?? [];
  const showPanel = canManage && candidateOpen;

  useEffect(() => {
    if (!candidateOpen) return;
    const handler = (event: MouseEvent) => {
      if (!suggestionRef.current?.contains(event.target as Node)) {
        setCandidateOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [candidateOpen]);

  const toggleCandidate = (candidate: SpaceMemberCandidateView) => {
    setSelected((current) =>
      current.some((item) => item.id === candidate.id)
        ? current.filter((item) => item.id !== candidate.id)
        : [...current, candidate],
    );
    setCandidateOpen(true);
  };

  const removeCandidate = (candidate: SpaceMemberCandidateView) => {
    setSelected((current) => current.filter((item) => item.id !== candidate.id));
  };

  const handleEmailKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showPanel) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveCandidate((index) => Math.min(index + 1, candidates.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveCandidate((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      if (activeCandidate >= 0 && candidates[activeCandidate]) {
        event.preventDefault();
        toggleCandidate(candidates[activeCandidate]);
      }
    } else if (event.key === "Escape") {
      setCandidateOpen(false);
      setActiveCandidate(-1);
    }
  };

  const invite = async () => {
    const addresses =
      selected.length > 0
        ? selected.map((candidate) => candidate.email)
        : [email.trim()].filter(Boolean);
    if (addresses.length === 0) {
      toast.error("请选择或输入要邀请的成员");
      return;
    }

    setInviting(true);
    try {
      const results = await Promise.allSettled(
        addresses.map((address) =>
          api.post(`/api/spaces/${space.id}/members`, { email: address, role }),
        ),
      );
      const failed = results.filter((result) => result.status === "rejected");
      const succeeded = results.length - failed.length;

      if (succeeded > 0) {
        toast.success(`已添加 ${succeeded} 名成员`);
        const failedEmails = new Set(
          addresses.filter((_, index) => results[index]?.status === "rejected"),
        );
        setSelected((current) =>
          current.filter((candidate) => failedEmails.has(candidate.email)),
        );
        setEmail("");
        if (failed.length === 0) {
          setRole("viewer");
          setCandidateOpen(false);
        }
        await mutate();
      }
      if (failed.length > 0) {
        const firstFailure = failed[0];
        const reason =
          firstFailure?.status === "rejected" && firstFailure.reason instanceof Error
            ? firstFailure.reason.message
            : "添加失败";
        toast.error(`${failed.length} 名成员添加失败：${reason}`);
      }
    } finally {
      setInviting(false);
    }
  };

  const changeRole = async (member: SpaceMemberView, nextRole: MemberRole) => {
    setUpdatingId(member.id);
    try {
      await api.patch(`/api/spaces/${space.id}/members/${member.id}`, {
        role: nextRole,
      });
      toast.success(`已将「${member.name}」设为${SPACE_ROLE_LABEL[nextRole]}`);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "修改角色失败");
    } finally {
      setUpdatingId(null);
    }
  };

  const removeMember = async (member: SpaceMemberView) => {
    setRemoving(true);
    try {
      await api.delete(`/api/spaces/${space.id}/members/${member.id}`);
      toast.success(`已移除「${member.name}」`);
      setPendingRemove(null);
      setPage(1);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移除失败");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="空间成员"
      description={`${space.name} · 我的角色：${SPACE_ROLE_LABEL[myRole]}`}
      size="lg"
      footer={
        <Button variant="secondary" onClick={onClose}>
          关闭
        </Button>
      }
    >
      <div className="space-y-4">
        {canManage ? (
          <form
            noValidate
            className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 sm:flex-row sm:items-start"
            onSubmit={(event) => {
              event.preventDefault();
              void invite();
            }}
          >
            <div className="relative min-w-0 flex-1" ref={suggestionRef}>
              <Input
                id="space-member-email"
                name="member-email"
                label="邀请成员"
                requiredMark
                type="text"
                inputMode="email"
                autoComplete="off"
                placeholder={
                  selected.length > 0
                    ? "继续输入以筛选更多成员"
                    : "输入已注册用户的邮箱或姓名"
                }
                value={email}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showPanel}
                aria-controls={
                  showPanel && candidates.length > 0 ? "space-member-candidates" : undefined
                }
                aria-activedescendant={
                  activeCandidate >= 0 && candidates[activeCandidate]
                    ? `space-member-candidate-${candidates[activeCandidate].id}`
                    : undefined
                }
                rightSlot={
                  <button
                    type="button"
                    aria-label={showPanel ? "收起成员候选" : "展开成员候选"}
                    aria-expanded={showPanel}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setCandidateOpen((open) => !open);
                      setActiveCandidate(-1);
                    }}
                    className="flex size-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                  >
                    <ChevronDown
                      className={cn(
                        "size-4 transition-transform duration-200",
                        showPanel ? "rotate-180" : "",
                      )}
                    />
                  </button>
                }
                onChange={(event) => {
                  setEmail(event.target.value);
                  setCandidateOpen(true);
                  setActiveCandidate(-1);
                }}
                onFocus={() => {
                  if (email.trim()) setCandidateOpen(true);
                }}
                onBlur={(event) => {
                  if (
                    !suggestionRef.current?.contains(
                      event.relatedTarget as Node | null,
                    )
                  ) {
                    setCandidateOpen(false);
                  }
                }}
                onKeyDown={handleEmailKeyDown}
              />
              {selected.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {selected.map((candidate) => (
                    <span
                      key={candidate.id}
                      className="inline-flex max-w-full items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary"
                    >
                      <span className="truncate" title={candidate.email}>
                        {candidate.name}
                      </span>
                      <button
                        type="button"
                        aria-label={`移除 ${candidate.name}`}
                        onClick={() => removeCandidate(candidate)}
                        className="rounded-full p-0.5 transition-colors hover:bg-primary/15"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              {showPanel ? (
                <div className="absolute top-full z-30 mt-1 max-h-84 w-full overflow-y-auto rounded-lg border border-border bg-surface py-1 shadow-lg">
                  {candidatesLoading ? (
                    <p className="px-3 py-2 text-xs text-muted">
                      {email.trim() ? "正在搜索…" : "正在加载…"}
                    </p>
                  ) : candidates.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-muted">
                      {email.trim() ? "未找到匹配的已注册用户" : "暂无可邀请的成员"}
                    </p>
                  ) : (
                    <ul
                      id="space-member-candidates"
                      role="listbox"
                      aria-label="匹配的已注册用户"
                      aria-multiselectable="true"
                    >
                      {candidates.map((candidate, index) => {
                        const isSelected = selected.some(
                          (item) => item.id === candidate.id,
                        );
                        return (
                          <li
                            key={candidate.id}
                            id={`space-member-candidate-${candidate.id}`}
                            role="option"
                            aria-selected={isSelected}
                            className={cn(
                              "flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors",
                              index === activeCandidate
                                ? "bg-primary-soft/70"
                                : "hover:bg-surface-muted/70",
                            )}
                            onMouseEnter={() => setActiveCandidate(index)}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => toggleCandidate(candidate)}
                          >
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                              {candidate.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {candidate.name}
                              </span>
                              <span className="block truncate text-xs text-muted">
                                {candidate.email}
                              </span>
                            </span>
                            <span
                              className={cn(
                                "flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                                isSelected
                                  ? "border-primary bg-primary text-white"
                                  : "border-border",
                              )}
                            >
                              {isSelected ? <Check className="size-3" /> : null}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
            <div className="flex items-center gap-2 sm:pt-[1.625rem]">
              <SelectMenu
                ariaLabel="成员角色"
                value={role}
                options={SPACE_MEMBER_ROLE_OPTIONS}
                onChange={(value) => setRole(value as MemberRole)}
                className="h-10 sm:w-28"
              />
              <Button
                variant="primary"
                type="submit"
                loading={inviting}
                disabled={selected.length === 0 && email.trim().length === 0}
              >
                <UserPlus className="size-4" />
                添加{selected.length > 0 ? `（${selected.length}）` : ""}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-muted">
            只有空间拥有者和管理员可以邀请成员或调整角色。
          </p>
        )}

        {isLoading || !data ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        ) : (
          <>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {displayMembers.map((member) => {
              const isOwner = member.role === "owner";
              const memberRole = member.role as SpaceRole;
              return (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center gap-3 px-3 py-2.5"
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                    {member.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {member.name}
                    </p>
                    <p className="truncate text-xs text-muted">{member.email}</p>
                  </div>

                  {isOwner ? (
                    <Badge tone="primary">拥有者</Badge>
                  ) : pendingRemove === member.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-danger">确认移除？</span>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={removing}
                        onClick={() => void removeMember(member)}
                      >
                        移除
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={removing}
                        onClick={() => setPendingRemove(null)}
                      >
                        取消
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <SelectMenu
                        ariaLabel={`${member.name} 的角色`}
                        value={memberRole === "owner" ? "admin" : memberRole}
                        options={SPACE_MEMBER_ROLE_OPTIONS}
                        disabled={!canManage || updatingId === member.id}
                        onChange={(value) =>
                          void changeRole(member, value as MemberRole)
                        }
                        className="h-8 w-24"
                      />
                      {canManage ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger hover:bg-danger-soft"
                          onClick={() => setPendingRemove(member.id)}
                          aria-label={`移除 ${member.name}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination
            className="px-3 py-2"
            page={data?.page ?? page}
            totalPages={totalPages}
            total={totalMembers}
            unit="名成员"
            onPageChange={setPage}
          />
          </>
        )}

        <p className="flex items-start gap-1.5 text-xs text-muted">
          <Users className="mt-0.5 size-3.5 shrink-0" />
          管理员可管理成员与空间设置；可编辑可上传、移动、删除文件；只读仅可浏览与下载。
        </p>
      </div>
    </Modal>
  );
}
