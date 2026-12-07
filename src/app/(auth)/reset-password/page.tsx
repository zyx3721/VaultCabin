import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { getSessionUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "重置密码" };

export default async function ResetPasswordPage() {
  const user = await getSessionUser();
  if (user) redirect("/");
  return <ResetPasswordForm />;
}
