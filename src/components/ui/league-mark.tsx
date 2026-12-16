"use client";
// The league's mark: the logo a commissioner uploads (League.logoUrl; Commissioner › League Settings › General), else
// the blue "CTE" squircle (original CTE Dynasty branding). Uploads are stored in the database (served by
// /api/upload/<file>): an image that has gone missing shows the fallback, never a broken image.
//
//   - `LeagueMark logoUrl size? shape? fallback? className?` — desktop top bar (squircle), League hub header (disc, its
//     own trophy fallback), the ⋯ sheet, the commissioner's logo picker.
//   - `FallbackImg src alt className style fallback` — an <img> that swaps to `fallback` when the file fails to load
//     (also before hydration: a load error that happened while the page was still server HTML is caught on mount).
//     Also behind the kit's Avatar and TeamLogo (./core: initials / monogram) and the image picker's preview.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cnV4 } from "@/lib/ui/tw-merge";

const cx = cnV4;

export function FallbackImg({
  src,
  alt,
  className,
  style,
  fallback,
  size,
}: {
  src: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
  fallback: ReactNode;
  /** the drawn size in px when fixed (width/height attributes; the styles still size it) */
  size?: number;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    // the error fired before React attached onError (server HTML): a finished load with no pixels is a failed one
    if (img && img.complete && img.naturalWidth === 0) setFailedSrc(src);
  }, [src]);
  if (failedSrc === src) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt={alt} width={size} height={size} decoding="async" className={className} style={style} onError={() => setFailedSrc(src)} />;
}

/** The blue "CTE" squircle (r9 at 32px, scaled): the letters in the voice face at 700 (the Press Box lockup's wordmark
 *  face), sized with the mark; the fixed brand blue in both themes (it is the logo, not the interactive accent). */
export function CteMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx("flex shrink-0 items-center justify-center bg-brand-600 font-voice font-bold leading-none text-white", className)}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.38)), borderRadius: Math.round((size * 9) / 32) }}
    >
      CTE
    </span>
  );
}

export function LeagueMark({
  logoUrl,
  size = 32,
  shape = "squircle",
  fallback,
  className,
}: {
  logoUrl: string | null | undefined;
  /** px; `null` leaves the logo's size to `className` (responsive sizes) */
  size?: number | null;
  /** squircle (r9 at 32px, the top bar) or disc (the hub's identity disc) */
  shape?: "squircle" | "disc";
  /** shown without a logo (or when its file is missing); default the blue CTE squircle; `null` = nothing */
  fallback?: ReactNode;
  className?: string;
}) {
  const fb = fallback === undefined ? <CteMark size={size ?? 32} className={className} /> : fallback;
  if (!logoUrl) return <>{fb}</>;
  return (
    <FallbackImg
      src={logoUrl}
      alt=""
      fallback={fb}
      size={size ?? undefined}
      className={cx("shrink-0 bg-surface object-cover ring-1 ring-line", shape === "disc" ? "rounded-full" : "", className)}
      style={size == null ? undefined : { width: size, height: size, ...(shape === "squircle" ? { borderRadius: Math.round((size * 9) / 32) } : {}) }}
    />
  );
}
