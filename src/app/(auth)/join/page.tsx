import { requireUser } from "@/lib/auth/session";
import { JoinForm } from "../forms";

export const metadata = { title: "Join a league" };

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  await requireUser();
  const { code } = await searchParams;
  return <JoinForm code={code} />;
}
