"use client";
// Player photos that fall back gracefully when a CDN has no picture (otherwise browsers render the alt text as
// broken-image text). `HeadshotImg` is the round photo used by PlayerHeadshot in ./core; `CutoutHeadshot` is the v4
// roster-row photo block used by HeadshotBadge variant="cutout" in ./fantasy. No imports from ./core (it imports us).
import { useEffect, useRef, useState } from "react";
import { cn, initials } from "@/lib/utils";

/** An <img> that failed before hydration never fires React's onError: check once mounted. */
function useBrokenCheck(ref: React.RefObject<HTMLImageElement | null>, onBroken: () => void, dep: unknown) {
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) onBroken();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep]);
}

function Initials({ name, size, className, style }: { name: string; size: number; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full bg-sunken font-bold text-muted ring-1 ring-line", className)}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)), ...style }}
    >
      {initials(name)}
    </span>
  );
}

export function HeadshotImg({ src, name, size, className }: { src: string; name: string; size: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useBrokenCheck(ref, () => setFailed(true), src);
  if (failed) return <Initials name={name} size={size} className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={src}
      alt={name}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
      style={{ width: size, height: size }}
    />
  );
}

/**
 * The v4 photo block (56 × 46 at `size` 48, scaled with `size`):
 *  1. a cut-out photo (transparent PNG, `cutoutSrc`) 48 × 46 with r8 bottom corners, its NFL logo (24) peeking out
 *     behind it at the left;
 *  2. else the opaque photo (`photoSrc`) in a 46 round mask with a small NFL logo badge (16) at its lower left;
 *  3. else the player's initials in that disc.
 * `def`: a team defense — `photoSrc` is the team logo, drawn 40 × 40 in the block. Never keys a photo on a canvas.
 * Give it `key={player.id}` so a different player starts over at step 1.
 */
export function CutoutHeadshot({
  cutoutSrc,
  photoSrc,
  logoSrc,
  name,
  size = 48,
  def,
  className,
}: {
  cutoutSrc?: string | null;
  photoSrc: string;
  logoSrc?: string | null;
  name: string;
  size?: number;
  def?: boolean;
  className?: string;
}) {
  const [stage, setStage] = useState<0 | 1 | 2>(cutoutSrc && !def ? 0 : 1);
  const ref = useRef<HTMLImageElement>(null);
  const next = () => setStage((s) => (s === 0 ? 1 : 2));
  useBrokenCheck(ref, next, stage);
  const k = size / 48;
  const px = (n: number) => Math.round(n * k * 2) / 2;
  const W = px(56);
  const H = px(46);
  const disc = px(46);

  let body: React.ReactNode;
  if (stage === 2) {
    body = <Initials name={name} size={disc} className="absolute top-0" style={{ left: px(9) }} />;
  } else if (def) {
    body = (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={ref}
        src={photoSrc}
        alt={name}
        loading="lazy"
        decoding="async"
        onError={() => setStage(2)}
        className="absolute object-contain"
        style={{ left: px(10), top: px(3), width: px(40), height: px(40) }}
      />
    );
  } else if (stage === 0) {
    body = (
      <>
        {logoSrc && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoSrc} alt="" aria-hidden loading="lazy" decoding="async" className="absolute left-0 object-contain" style={{ top: px(10), width: px(24), height: px(24) }} />
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={ref}
          src={cutoutSrc!}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={next}
          className="absolute top-0 object-cover"
          style={{ left: px(8), width: px(48), height: H, objectPosition: "50% 12%", borderRadius: `0 0 ${px(8)}px ${px(8)}px` }}
        />
      </>
    );
  } else {
    const badge = px(16);
    body = (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={ref}
          src={photoSrc}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={next}
          className="absolute top-0 rounded-full bg-sunken object-cover"
          style={{ left: px(9), width: disc, height: disc }}
        />
        {logoSrc && (
          <span
            aria-hidden
            className="absolute grid place-items-center rounded-full bg-surface shadow-[0_0_0_1px_rgb(var(--c-line))]"
            style={{ left: px(4), bottom: -px(2), width: badge, height: badge }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoSrc} alt="" loading="lazy" decoding="async" className="object-contain" style={{ width: px(12), height: px(12) }} />
          </span>
        )}
      </>
    );
  }
  return (
    <span className={cn("relative block shrink-0", className)} style={{ width: W, height: H }}>
      {body}
    </span>
  );
}
