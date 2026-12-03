"use client";
// Registers the service worker and offers to enable phone push notifications (TD alerts etc).
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { toast } from "sonner";
import { buttonClass, IconButton } from "@/components/ui/core";
import { Close } from "@/components/ui/icons";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function subscribeToPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    toast.error("This browser doesn't support push. On iPhone, add CTE Dynasty to your Home Screen first (Share → Add to Home Screen).");
    return false;
  }
  const keyRes = await fetch("/api/push/key").then((r) => r.json()).catch(() => null);
  if (!keyRes?.publicKey) {
    toast.error("Push notifications are not configured on the server yet (VAPID keys missing).");
    return false;
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") {
    toast.error("Notifications were blocked. Enable them in your browser/phone settings.");
    return false;
  }
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(keyRes.publicKey) }));
  const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
  if (res.ok) toast.success("Phone alerts enabled! You'll get touchdown alerts and league updates.");
  return res.ok;
}

export function PushPrompt() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    try {
      if (localStorage.getItem("cte-push-dismissed")) return;
    } catch {}
    if (typeof Notification !== "undefined" && Notification.permission === "default") setShow(true);
  }, []);
  if (!show) return null;
  // v4: a bordered card (ring, radius 16) on the page — a grey disc with the bell, a bold title over one grey line,
  // a capsule Enable button and a dismiss ×
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pt-3">
      <div role="region" aria-label="Phone alerts" className="card animate-rise flex items-center gap-3 py-2.5 pl-3 pr-1.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sunken text-brand-600 dark:text-brand-400" aria-hidden>
          <BellRing size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-subhead font-bold text-ink">Touchdown Alerts</span>
          <span className="block text-footnote text-muted">Get a phone alert the moment one of your players scores.</span>
        </span>
        <button
          type="button"
          className={buttonClass("primary", "sm", "shrink-0")}
          onClick={async () => {
            if (await subscribeToPush()) setShow(false);
          }}
        >
          Enable
        </button>
        <IconButton
          label="Dismiss phone alerts prompt"
          size="sm"
          onClick={() => {
            setShow(false);
            try {
              localStorage.setItem("cte-push-dismissed", "1");
            } catch {}
          }}
        >
          <Close size={12} />
        </IconButton>
      </div>
    </div>
  );
}
