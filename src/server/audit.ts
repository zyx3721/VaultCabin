import { headers } from "next/headers";
import { prisma } from "@/server/db/client";
import { getRequestIp } from "@/server/http/request-ip";

export type AuditInput = {
  userId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
};

/**
 * 写入审计日志。审计失败不影响主业务流程，但必须留下服务端错误。
 * 调用方不得把密码、令牌、提取码等敏感信息放入 metadata。
 */
export async function audit(input: AuditInput): Promise<void> {
  try {
    const requestHeaders = await headers();
    const ip = getRequestIp(requestHeaders);
    const userAgent = requestHeaders.get("user-agent")?.slice(0, 512) ?? null;

    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        ip,
        userAgent,
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      },
    });
  } catch (error) {
    console.error("[audit] 写入审计日志失败", error);
  }
}