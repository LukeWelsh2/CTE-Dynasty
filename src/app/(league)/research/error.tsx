"use client";
// A Research sub-tab whose data failed: the title and the strip stay, the panel says so with Try Again.
import { LoadFailed } from "@/components/research/load-failed";

export default function ResearchError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mt-6">
      <LoadFailed what="Research" reset={reset} />
    </div>
  );
}
