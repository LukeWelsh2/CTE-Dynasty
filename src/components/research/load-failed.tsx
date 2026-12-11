"use client";
// "Couldn't Load · Try Again": a Research data block (or a whole sub-tab, from research/error.tsx) that failed to load.
// The strip and the pills stay; Try Again re-requests the page's data.
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { EmptyRow, EmptyState, buttonClass } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";

export function LoadFailed({ what = "This", reset, variant = "block" }: { what?: string; reset?: () => void; variant?: "block" | "row" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const retry = () =>
    start(() => {
      router.refresh();
      reset?.();
    });
  const button = (
    <button type="button" data-retry="" onClick={retry} disabled={pending} className={buttonClass("tinted", "sm")}>
      {pending ? "Loading…" : "Try Again"}
    </button>
  );
  if (variant === "row") return <EmptyRow icon={<Icon name="warn" size={20} />} title="Couldn't Load" sub={`${what} didn't load. Check your connection and try again.`} action={button} />;
  return (
    <EmptyState title="Couldn't Load" icon={<Icon name="warn" size={32} />}>
      <p>{what} didn&apos;t load. Check your connection and try again.</p>
      <div className="mt-3">{button}</div>
    </EmptyState>
  );
}
