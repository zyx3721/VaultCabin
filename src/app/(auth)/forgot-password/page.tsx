import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { getSessionUser } from "@/server/auth/session";
import { getPublicAuthMethods } from "@/server/services/auth-config";

export const metadata: Metadata = { title: "找回密码" };

export default async function ForgotPasswordPage() {
  const user = await getSessionUser();
  if (user) redirect("/");
  const methods = await getPublicAuthMethods();
  return <ForgotPasswordForm enabled={methods.passwordReset.enabled} />;
}
