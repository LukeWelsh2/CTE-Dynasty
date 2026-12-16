"use client";
// Always mounted by the app shell, draws nothing. Two jobs for the stalled-refresh workaround (@/lib/realtime/refresh,
// "Stalled refreshes"): its trivial state update is the nudge that releases a refresh React has parked, and the
// shell's asOf prop (a new value with every server render of the shell) tells the module when a refreshed page
// reached the screen, so no nudge follows a refresh that already landed.
import { useEffect, useLayoutEffect, useState } from "react";
import { registerRefreshNudge, shellRendered } from "@/lib/realtime/refresh";

export function RefreshNudge({ asOf }: { asOf: number }) {
  const [, setNudges] = useState(0);
  useEffect(() => registerRefreshNudge(() => setNudges((n) => n + 1)), []);
  // a layout effect: runs in the commit that put the new render on screen
  useLayoutEffect(() => shellRendered(asOf), [asOf]);
  return null;
}
