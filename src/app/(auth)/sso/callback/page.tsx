import type { Metadata } from "next";
import { WecomSsoCallback } from "@/components/auth/wecom-sso-callback";

export const metadata: Metadata = { title: "统一认证登录" };
export const dynamic = "force-dynamic";

export default function WecomSsoCallbackPage() {
  return <WecomSsoCallback />;
}
