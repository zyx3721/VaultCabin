import { normalizeIpAddress } from "@/lib/format";

/** 从请求头读取客户端 IP，并统一 IPv4-mapped/回环 IPv6 的展示。 */
export function getRequestIp(headers: { get(name: string): string | null }): string | null {
  const forwarded = headers.get("x-forwarded-for");
  const raw = forwarded?.split(",")[0]?.trim() || headers.get("x-real-ip") || null;
  return raw ? normalizeIpAddress(raw) : null;
}
