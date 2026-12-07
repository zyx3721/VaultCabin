"use client";

import { useState } from "react";
import { Button, Input, Modal, PasswordInput, Select } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import type { AdminUser } from "@/lib/types";

const GB = 1024 * 1024 * 1024;

type Mode = { mode: "create" } | { mode: "edit"; user: AdminUser };

export function UserDialog({
  state,
  onClose,
  onSaved,
}: {
  state: Mode;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const editing = state.mode === "edit";
  const editingUser = state.mode === "edit" ? state.user : null;

  const [username, setUsername] = useState(editingUser?.username ?? "");
  const [email, setEmail] = useState(editingUser?.email ?? "");
  const [name, setName] = useState(editingUser?.name ?? "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "user">(
    editingUser?.role === "admin" ? "admin" : "user",
  );
  const [quotaGB, setQuotaGB] = useState(
    editingUser ? String(Math.max(1, Math.round(editingUser.quotaBytes / GB))) : "10",
  );
  const [status, setStatus] = useState<"active" | "disabled">(
    editingUser?.status === "disabled" ? "disabled" : "active",
  );
  const [resetPassword, setResetPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedUsername) {
      toast.error("用户名不能为空");
      return;
    }
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizedUsername)) {
      toast.error("用户名需为 3-32 位小写字母、数字、点、下划线或连字符");
      return;
    }
    if (!normalizedEmail) {
      toast.error("邮箱不能为空");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      toast.error("请输入有效的邮箱地址");
      return;
    }
    if (!editing) {
      if (!password) {
        toast.error("初始密码不能为空");
        return;
      }
      if (password.length < 8) {
        toast.error("密码至少 8 位");
        return;
      }
    }

    const quotaBytes = Math.max(1, Number(quotaGB) || 1) * GB;
    if (editingUser && quotaBytes < editingUser.usedBytes) {
      toast.error(`配额不能低于已用空间 ${formatBytes(editingUser.usedBytes)}`);
      return;
    }

    setBusy(true);
    try {
      if (state.mode === "edit") {
        const payload: Record<string, unknown> = {
          email: normalizedEmail,
          name: name.trim(),
          quotaBytes,
          role,
          status,
        };
        if (resetPassword.trim()) payload.password = resetPassword.trim();
        await api.patch(`/api/admin/users/${state.user.id}`, payload);
        window.dispatchEvent(
          new CustomEvent("vaultcabin:user-updated", { detail: { id: state.user.id } }),
        );
        toast.success("用户已更新");
      } else {
        await api.post("/api/admin/users", {
          username: normalizedUsername,
          email: normalizedEmail,
          name,
          password,
          role,
          quotaBytes,
        });
        toast.success("用户已创建");
      }
      onSaved();
      onClose();
    } catch (submitError) {
      toast.error(submitError instanceof Error ? submitError.message : "保存失败");
    } finally {
      setBusy(false);
    }
  };

  const handleEnter = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    void submit();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "编辑用户" : "新建用户"}
      description={state.mode === "edit" ? state.user.email : "创建后可使用用户名或邮箱和密码登录"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={busy} onClick={submit}>
            {editing ? "保存修改" : "创建用户"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3" onKeyDown={handleEnter}>
        <Input
          label="用户名"
          requiredMark
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          maxLength={32}
          hint={editing ? "用户名创建后不可修改" : "3-32 位小写字母、数字、点、下划线或连字符"}
          disabled={editing}
          autoFocus={!editing}
        />

        {editing ? (
          <Input
            label="邮箱"
            requiredMark
            type="text"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        ) : (
          <Input
            label="邮箱"
            requiredMark
            type="text"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}

        <Input
          label="显示名称"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={64}
          placeholder="留空则使用用户名"
        />

        {editing ? (
          <PasswordInput
            label="重置密码（留空则不修改）"
            value={resetPassword}
            onChange={(event) => setResetPassword(event.target.value)}
            autoComplete="new-password"
            hint="至少 8 位"
          />
        ) : (
          <PasswordInput
            label="初始密码"
            requiredMark
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            hint="至少 8 位"
          />
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="角色"
            value={role}
            onChange={(value) => setRole(value === "admin" ? "admin" : "user")}
            options={[
              { value: "user", label: "普通用户" },
              { value: "admin", label: "管理员" },
            ]}
          />

          <Input
            label="配额（GB）"
            type="number"
            min={1}
            max={1024}
            value={quotaGB}
            onChange={(event) => setQuotaGB(event.target.value)}
            hint={editingUser ? `已用 ${formatBytes(editingUser.usedBytes)}` : undefined}
          />
        </div>

        {editing ? (
          <Select
            label="账号状态"
            value={status}
            onChange={(value) => setStatus(value === "disabled" ? "disabled" : "active")}
            options={[
              { value: "active", label: "正常" },
              { value: "disabled", label: "禁用" },
            ]}
          />
        ) : null}
      </div>
    </Modal>
  );
}
