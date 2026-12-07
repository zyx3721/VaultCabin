"use client";

import { Trash2, UserPlus, Users } from "lucide-react";
import { useState } from "react";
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
import {
  isSpaceManageRole,
  SPACE_MEMBER_ROLE_OPTIONS,
  SPACE_ROLE_LABEL,
  type SpaceRole,
} from "@/lib/spaces";
import type { SpaceMemberView, SpaceView } from "@/lib/types";

type MembersResponse = {
  myRole: SpaceRole;
  members: SpaceMemberView[];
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
  const { data, isLoading, mutate } = useSWR<MembersResponse>(
    `/api/spaces/${space.id}/members`,
    api.get,
  );
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("viewer");
  const [inviting, setInviting] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const myRole = data?.myRole ?? space.role;
  const canManage = isSpaceManageRole(myRole);
  const members = data?.members ?? [];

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
            <div className="min-w-0 flex-1">
              <Input
                label="邀请成员"
                type="text"
                inputMode="email"
                placeholder="输入已注册用户的邮箱"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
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
          <ul className="divide-y divide-border rounded-lg border border-border">
            {members.map((member) => {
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
        )}

        <p className="flex items-start gap-1.5 text-xs text-muted">
          <Users className="mt-0.5 size-3.5 shrink-0" />
          管理员可管理成员与空间设置；可编辑可上传、移动、删除文件；只读仅可浏览与下载。
        </p>
      </div>
    </Modal>
  );
}
