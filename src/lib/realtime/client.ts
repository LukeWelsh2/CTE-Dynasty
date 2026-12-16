"use client";
// Browser side of live updates. One shared EventSource per page; components subscribe to topics.
//   useLiveEvents(["league:abc"], (e) => { if (e.type === "score.update") ... })
// The stream has no replay: when it drops and EventSource reconnects by itself, whatever was sent in between never
// arrives, so a reconnect asks for one page refresh (refreshAfterReconnect, ./refresh).
// Every message is first recorded in the live store (./live-store), before any handler runs, so a screen that gets
// fresh server props can keep the live values that are newer than its render (the asOf rule there).
import { useEffect, useRef, useSyncExternalStore } from "react";
import { liveStore } from "./live-store";
import { refreshAfterReconnect } from "./refresh";

export interface LiveEvent<T = unknown> {
  topic: string;
  type: string;
  data: T;
  at: string;
}

type Handler = (e: LiveEvent) => void;

const handlers = new Map<string, Set<Handler>>();
let source: EventSource | null = null;
let currentKey = "";
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function connect() {
  const topicList = [...handlers.keys()].filter((t) => (handlers.get(t)?.size ?? 0) > 0).sort();
  const key = topicList.join(",");
  if (key === currentKey && source) return;
  currentKey = key;
  source?.close();
  source = null;
  if (typeof window === "undefined") return;
  source = new EventSource(`/api/stream?topics=${encodeURIComponent(key)}`);
  source.onmessage = (msg) => {
    try {
      const evt = JSON.parse(msg.data) as LiveEvent;
      try {
        liveStore.record(evt);
      } catch {}
      handlers.get(evt.topic)?.forEach((h) => h(evt));
      handlers.get("*")?.forEach((h) => h(evt));
    } catch {}
  };
  // a drop on this stream (not a topic change: that closes it and opens a fresh one)
  let dropped = false;
  source.onerror = () => {
    // EventSource reconnects by itself (the server's retry: 3000); the reopen catches the page up
    dropped = true;
  };
  source.onopen = () => {
    if (!dropped) return;
    dropped = false;
    refreshAfterReconnect();
  };
}

function scheduleConnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, 50);
}

const noSubscribe = () => () => {};

/**
 * false while React hydrates server HTML (and on the server), true otherwise — including a component that mounts on a
 * client navigation. A screen reads the live store only when true: the server never has live values, so reading them
 * while hydrating (a streamed boundary can hydrate after events arrived) would not match the server's HTML.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

export function useLiveEvents(topics: (string | null | undefined)[], handler: Handler) {
  const ref = useRef(handler);
  ref.current = handler;
  const key = topics.filter(Boolean).join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    const h: Handler = (e) => ref.current(e);
    for (const t of list) {
      if (!handlers.has(t)) handlers.set(t, new Set());
      handlers.get(t)!.add(h);
    }
    scheduleConnect();
    return () => {
      for (const t of list) handlers.get(t)?.delete(h);
      scheduleConnect();
    };
  }, [key]);
}
