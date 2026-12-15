"use client";
// Works around a React 19.2 hydration bug (the React that Next 15.5 bundles; fixed in React 19.3).
//
// While the page is still streaming, a server-made child can reach the browser as a "lazy" placeholder that is not
// ready yet: the route under <main> waits for its error.tsx chunk to load, and the RSC encoder moves elements past
// the first ~3 KB of a row into a later row. When such a child sits directly under a host element (<main>, <div>)
// React pauses on that element and, once the child is ready, replays it. The replay looks for the element's own DOM
// node inside itself, finds the route's first child instead, throws hydration error #418 and client-renders the
// whole page. That removes the hidden streamed segments, so every later streaming script then fails with
// "Cannot read properties of null (reading 'parentNode')".
//
// A child that is resolved inside a function component is replayed without that check, so server content that
// would otherwise sit directly under a host element in the app shell goes through HydrationSlot.
import type { ReactNode } from "react";

/** Passes its children through unchanged, but they are resolved inside a component instead of a host element. */
export function HydrationSlot({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** The shell's <main>. Rendered here so the route content under it always sits in a HydrationSlot made on the
 *  client, which the RSC encoder can never defer. */
export function ShellMain({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <main className={className}>
      <HydrationSlot>{children}</HydrationSlot>
    </main>
  );
}
