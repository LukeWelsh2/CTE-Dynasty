import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginForm } from "../forms";
import { safeAppPath } from "@/lib/feedback/logic";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { next } = await searchParams;
  // the sign-in action checks it again; an off-site "next" is dropped here so it never reaches the form
  return <LoginForm next={safeAppPath(next) ?? undefined} />;
}
