"use client";

import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { Button, Input, Modal, Select } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import type { CreatedShare, ItemView } from "@/lib/types";

export function ShareDialog({
  item,
  onClose,
}: {
  item: ItemView;
  onClose: () => void;
}) {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [expires, setExpires] = useState("0");
  const [maxDownloads, setMaxDownloads] = useState("0");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedShare | null>(null);
  const [copied, setCopied] = useState(false);

  const shareLink =
    created && typeof window !== "undefined"
      ? `${window.location.origin}/s/${created.token}`
      : "";

  const submit = async () => {
    const code = password.trim();
    if (code && !/^[A-Za-z0-9]{4,16}$/.test(code)) {
      setPasswordError("提取码需为 4-16 位字母或数字");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const share = await api.post<CreatedShare>("/api/shares", {
        ...(item.kind === "file" ? { fileId: item.id } : { folderId: item.id }),
        password: code || null,
        expiresInDays: Number(expires) > 0 ? Number(expires) : null,
        maxDownloads: Number(maxDownloads) > 0 ? Number(maxDownloads) : null,
      });
      setCreated(share);
      window.dispatchEvent(new Event("vaultcabin:shares-changed"));
      toast.success("分享链接已创建");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "创建分享失败");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!created) return;
    try {
      await copyText(`${shareLink} 提取码：${created.code}`);
      setCopied(true);
      toast.success("链接和提取码已复制");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("复制失败，请手动选择复制");
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={item.kind === "file" ? "分享文件" : "分享文件夹"}
      description={`分享对象：${item.name}`}
    >
      {created ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface-muted p-4">
            <div className="flex items-start gap-2">
              <Link2 className="mt-0.5 size-4 shrink-0 text-muted" />
              <div className="min-w-0">
                <p className="text-xs text-muted">分享链接</p>
                <p className="mt-1 break-all text-sm text-foreground">{shareLink}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
              <span className="text-xs text-muted">提取码</span>
              <span className="font-mono text-lg font-semibold tracking-[0.3em] text-foreground">
                {created.code}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={copy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "已复制" : "复制链接和提取码"}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              完成
            </Button>
          </div>

          <p className="text-xs text-muted">
            提取码仅在此处显示一次，请及时复制。链接可在「我的分享」中查看或取消。
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <Input
            label="提取码（留空自动生成）"
            value={password}
            onChange={(event) => {
              const value = event.target.value;
              setPassword(value);
              setPasswordError(
                value.trim() && !/^[A-Za-z0-9]{4,16}$/.test(value.trim())
                  ? "提取码需为 4-16 位字母或数字"
                  : null,
              );
            }}
            maxLength={16}
            placeholder="4-16 位字母或数字"
            hint="访问者需要输入提取码才能下载"
            error={passwordError ?? undefined}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="有效期"
              value={expires}
              onChange={setExpires}
              options={[
                { value: "0", label: "永久有效" },
                { value: "7", label: "7 天" },
                { value: "30", label: "30 天" },
                { value: "90", label: "90 天" },
              ]}
            />

            <Select
              label="下载次数限制"
              value={maxDownloads}
              onChange={setMaxDownloads}
              options={[
                { value: "0", label: "不限次数" },
                { value: "1", label: "1 次" },
                { value: "10", label: "10 次" },
                { value: "100", label: "100 次" },
              ]}
            />
          </div>

          {error ? (
            <p className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={onClose}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              loading={loading}
              disabled={Boolean(password.trim()) && Boolean(passwordError)}
            >
              创建分享
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}