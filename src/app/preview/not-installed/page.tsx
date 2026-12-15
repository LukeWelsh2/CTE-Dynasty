// /preview when the prototype bundle isn't on this server yet, or the viewer may not see it (canViewPreview: members of an
// imported league, no demo accounts; see preview/README.md). It carries its own CTE Dynasty branding like the sign-in screens.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { House, Monitor, RefreshCw } from "lucide-react";
import { buttonClass } from "@/components/ui/core";
import { getCurrentUser } from "@/lib/auth/session";
import { previewFileInfo } from "@/lib/preview/files";
import { canViewPreview } from "@/lib/preview/access";

export const metadata: Metadata = { title: "New Design Preview", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PreviewNotInstalled() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=%2Fpreview");
  const allowed = await canViewPreview(user);
  // installed since the redirect (or someone bookmarked this page): go straight to it
  if (allowed && (await previewFileInfo("index.html"))) redirect("/preview");
  return (
    <main className="flex min-h-screen min-h-dvh items-center justify-center bg-surface px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="w-full max-w-md text-center">
        <Link href="/" className="mx-auto mb-6 flex w-fit flex-col items-center gap-2.5" aria-label="CTE Dynasty home">
          <span className="flex h-12 w-12 items-center justify-center rounded-tile bg-brand-600 text-title-2 tracking-[-0.04em] text-white">CTE</span>
          {/* the Press Box wordmark: italic caps with the leaning slash */}
          <span className="slash flex items-center gap-2 font-voice italic uppercase text-wordmark text-ink">
            <span className="t-italic-pad">CTE Dynasty</span>
          </span>
        </Link>
        <div className="card px-6 py-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent" aria-hidden>
            <Monitor size={22} />
          </span>
          <h1 className="mt-4 text-balance t-display-sm text-ink">
            <span className="t-italic-pad">{allowed ? "Preview Not Installed Yet" : "Preview Not Available"}</span>
          </h1>
          <p className="mx-auto mt-1.5 max-w-sm text-callout text-muted">
            {allowed ? "The new-design prototype isn't on this site yet. Check back after the commissioner adds it." : "The new-design preview is for members of the league. Sign in with your own account to see it."}
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Link href="/" className={buttonClass("primary", "md")}>
              <House size={16} aria-hidden /> Back to the League
            </Link>
            {allowed && (
              <a href="/preview" className={buttonClass("secondary", "md")}>
                <RefreshCw size={16} aria-hidden /> Try Again
              </a>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
