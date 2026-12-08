"use client";
// team/loading.tsx is also the nearest loading boundary for /team/* pages that have no loading.tsx of their own
// (e.g. /team/keepers): show the Roster skeleton only on /team itself and the given fallback anywhere else.
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function RosterLoadingSwitch({ roster, other }: { roster: ReactNode; other: ReactNode }) {
  const path = usePathname();
  return <>{path === "/team" || path == null ? roster : other}</>;
}
