"use client";

import { Trash2, UserPlus, Users } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import useSWR from "swr";
import {
  Badge,
  Button,
  Input,
  Modal,
  Skeleton,
} from "@/components/ui";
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
    `/api/spaces/${space.id}/members?page=${page}&pageSize=20`,
    api.get,
  );
  const [email, setEmail] = useState("");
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
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 20)));

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(email.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [email]);

  const { data: candidateData, isLoading: candidatesLoading } = useSWR<{
    users: SpaceMemberCandidateView[];
  }>(
    canManage && searchTerm.length > 0
      ? `/api/spaces/${space.id}/members/candidates?query=${encodeURIComponent(searchTerm)}`
      : null,
    api.get,
  );
  const candidates = candidateData?.users ?? [];
  const showCandidates = canManage && candidateOpen && email.trim().length > 0;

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

  const selectCandidate = (candidate: SpaceMemberCandidateView) => {
    setEmail(candidate.email);
    setCandidateOpen(false);
    setActiveCandidate(-1);
  };

  const handleEmailKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showCandidates) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveCandidate((index) => Math.min(index + 1, candidates.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveCandidate((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      if (activeCandidate >= 0 && candidates[activeCandidate]) {
        event.preventDefault();
        selectCandidate(candidates[activeCandidate]);
      }
    } else if (event.key === "Escape") {
      setCandidateOpen(false);
      setActiveCandidate(-1);
    }
  };

  const invite = async () => {
    const address = email.trim();
    if (!address) {
      toast.error("请输入成员邮箱");
      return;
    }
    setInviting(true);
    try {
      await api.post(`/api/spaces/${space.id}/members`, { email: address, role });
      toast.success("成员已添加");
      setEmail("");
      setRole("viewer");
      setCandidateOpen(false);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "添加失败");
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
            className="flex flex-col gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 sm:flex-row sm:items-end"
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
                placeholder="输入已注册用户的邮箱或姓名"
                value={email}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showCandidates}
                aria-controls="space-member-candidates"
                aria-activedescendant={
                  activeCandidate >= 0 && candidates[activeCandidate]
                    ? `space-member-candidate-${candidates[activeCandidate].id}`
                    : undefined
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
              {showCandidates ? (
                <div className="absolute top-full z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-border bg-surface py-1 shadow-lg">
                  {candidatesLoading ? (
                    <p className="px-3 py-2 text-xs text-muted">正在搜索…</p>
                  ) : candidates.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-muted">
                      未找到匹配的已注册用户
                    </p>
                  ) : (
                    <ul
                      id="space-member-candidates"
                      role="listbox"
                      aria-label="匹配的已注册用户"
                    >
                      {candidates.map((candidate, index) => (
                        <li
                          key={candidate.id}
                          id={`space-member-candidate-${candidate.id}`}
                          role="option"
                          aria-selected={index === activeCandidate}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors",
                            index === activeCandidate
                              ? "bg-primary-soft/70"
                              : "hover:bg-surface-muted/70",
                          )}
                          onMouseEnter={() => setActiveCandidate(index)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectCandidate(candidate)}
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
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
            <SelectMenu
              ariaLabel="成员角色"
              value={role}
              options={SPACE_MEMBER_ROLE_OPTIONS}
              onChange={(value) => setRole(value as MemberRole)}
              className="h-10 sm:w-28"
            />
            <Button variant="primary" type="submit" loading={inviting}>
              <UserPlus className="size-4" />
              添加
            </Button>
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted">
            <span>
              共 {totalMembers} 名成员，第 {data?.page ?? page} / {totalPages} 页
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
