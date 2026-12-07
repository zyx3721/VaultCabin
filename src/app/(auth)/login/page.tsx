import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getSessionUser } from "@/server/auth/session";
import { getPublicAuthMethods } from "@/server/services/auth-config";

export const metadata: Metadata = { title: "登录" };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect("/");

  const methods = await getPublicAuthMethods();
  return <LoginForm methods={methods} />;
}
