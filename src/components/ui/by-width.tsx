"use client";
// One of two layouts by viewport width (Tailwind `md`, 768px). The server can't know the width, so it sends both and
// the layouts' own `md:hidden` / `hidden md:block` classes pick one on first paint; after hydration the hidden one
// unmounts, so a long list doesn't keep a second, invisible copy of every row (DOM nodes, React state, <img>s). A
// resize or rotation across 768px mounts the other one from the same server payload (no request).
import { useEffect, useState } from "react";

const MD_MQ = "(min-width: 768px)";

export function ByWidth({ phone, wide }: { phone: React.ReactNode; wide: React.ReactNode }) {
  const [md, setMd] = useState<boolean | null>(null);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(MD_MQ);
    const on = () => setMd(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return (
    <>
      {md !== true && phone}
      {md !== false && wide}
    </>
  );
}
