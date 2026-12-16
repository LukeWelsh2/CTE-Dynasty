"use client";
// Player card (S4-F) band: the NFL team-colour block at the top of the card (sheet and page) — owner line (the team
// links to its page), the name in the voice (italic caps, white on the team colour), NFL logo with "City • #jersey /
// Position / Bye Week", the outlined position watermark and the cut-out photo — and the tab strip under it (voice
// caps, a 3px white underline; roving tabindex; ←/→/Home/End move between tabs).
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { NflLogo, TeamName } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import { nflCutoutUrl } from "@/lib/nfl/images";
import { logoNeedsDisc } from "@/lib/nfl/team-colors";
import { cn } from "@/lib/utils";
import { FitText } from "./bits";
import { CARD_TABS, type CardTab } from "./logic";
import type { CardHead } from "./types";

/** "Avery - Team A · Starter" / "Avery - Team A · Starting at Flex" / "Free Agent" / "Free Agent · Waivers · Clears
 *  Sat" (plain text) */
export function ownerLineText(head: CardHead): string {
  if (head.owner) return `${teamLabel(head.owner.name, head.owner.manager)} · ${head.owner.slotWords}`;
  const w = head.ownerWord;
  if (w.kind === "waivers") return `Free Agent · ${w.text}`;
  if (w.kind === "locked") return "Free Agent · Locked Until Waivers Run";
  return "Free Agent";
}

/** The owner line as rendered: the team (a link to its page) with its manager's first name set smaller (TeamName),
 *  then the slot words. */
function OwnerLine({ head }: { head: CardHead }) {
  if (!head.owner) return <>{ownerLineText(head)}</>;
  return (
    <>
      <Link href={`/teams/${encodeURIComponent(head.owner.teamId)}`} className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80">
        <TeamName team={{ id: head.owner.teamId, name: head.owner.name }} manager={head.owner.manager} wrap />
      </Link>
      {` · ${head.owner.slotWords}`}
    </>
  );
}

// the band name's fit steps: the full name at 28px, then at the 22px floor, then the short form ("C. McCaffrey") the
// same way; the last step truncates
const NAME_SIZES = ["text-display-sm", "text-display-xs"] as const;

/**
 * The player's name in the voice (italic caps), white on the team colour: the fullest form at the largest size that
 * fits on one line (re-measured when the box resizes), as FitText does with forms.
 */
function BandName({ full, short, as: Tag, id, className }: { full: string; short: string; as: "h1" | "h2"; id?: string; className?: string }) {
  const steps = useMemo(() => {
    const forms = short && short !== full ? [full, short] : [full];
    return forms.flatMap((text) => NAME_SIZES.map((size) => ({ text, size })));
  }, [full, short]);
  const ref = useRef<HTMLHeadingElement | null>(null);
  const [i, setI] = useState(0);
  const key = steps.map((st) => `${st.text}@${st.size}`).join("|");
  useLayoutEffect(() => {
    setI(0);
  }, [key]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth + 1 && i < steps.length - 1) setI(i + 1);
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - w) > 1) {
        w = el.clientWidth;
        setI(0);
      }
    });
    ro.observe(el);
    // measured before the voice face loaded (a wider fallback), the name may have stepped down needlessly: fit again
    let live = true;
    document.fonts?.ready.then(() => live && setI(0)).catch(() => {});
    return () => {
      live = false;
      ro.disconnect();
    };
  }, []);
  const step = steps[Math.min(i, steps.length - 1)]!;
  return (
    <Tag ref={ref} id={id} title={full} className={cn("block min-w-0 truncate pr-[0.08em] font-voice uppercase italic", step.size, className)}>
      {step.text}
    </Tag>
  );
}

/** The cut-out photo (the transparent full headshot); else the round photo. A defense has none: its logo is already
 *  on the band. */
function BandPhoto({ head }: { head: CardHead }) {
  const p = head.player;
  // drawn 110 × 80 (object-contain): 330 × 240 is 1:1 on a 3x screen
  const cut = !p.isDef && p.espnId ? nflCutoutUrl(p.espnId, 330) : null;
  const round = p.isDef ? null : `https://sleepercdn.com/content/nfl/players/thumb/${encodeURIComponent(p.id)}.jpg`;
  const [stage, setStage] = useState<0 | 1 | 2>(cut ? 0 : round ? 1 : 2);
  if (stage === 2) return null;
  if (stage === 0 && cut)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={cut} alt="" aria-hidden decoding="async" onError={() => setStage(1)} className="absolute bottom-3 right-2 h-[80px] w-[110px] object-contain object-bottom" />
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={round!}
      alt=""
      aria-hidden
      onError={() => setStage(2)}
      className={cn("absolute bottom-3 right-4 h-[72px] w-[72px] object-contain", !p.isDef && "rounded-full bg-white/90 object-cover ring-2 ring-white/60")}
    />
  );
}

/** The outlined italic position code behind the photo (decoration). */
function Watermark({ pos, alone }: { pos: string; alone?: boolean }) {
  return (
    <svg aria-hidden width="120" height="56" viewBox="0 0 120 56" className={cn("pointer-events-none absolute bottom-3 overflow-visible", alone ? "right-4" : "right-[84px]")}>
      <text
        x="118"
        y="46"
        className="font-voice"
        textAnchor="end"
        fontSize="52"
        fontStyle="italic"
        fontWeight="700"
        fill="none"
        stroke="rgb(255 255 255 / 0.55)"
        strokeWidth="1.25"
      >
        {pos}
      </text>
    </svg>
  );
}

export interface BandProps {
  head: CardHead;
  fill: string;
  /** the sheet keeps a 65px row for its top bar; the page puts its action pill there */
  top: React.ReactNode;
  tabs: React.ReactNode;
  nameId?: string;
  /** the page's band name is its h1; the sheet's is an h2 */
  heading?: "h1" | "h2";
  className?: string;
}

/** The band's team line, fullest first: "Philadelphia • #26", then "PHI • #26". */
function teamLineForms(p: CardHead["player"]): string[] {
  const num = p.number !== null && !p.isDef ? ` • #${p.number}` : "";
  const full = `${p.city ?? "Free Agent"}${num}`;
  return p.city && p.team && p.team !== p.city ? [full, `${p.team}${num}`] : [full];
}

export function Band({ head, fill, top, tabs, nameId, heading = "h2", className }: BandProps) {
  const p = head.player;
  const disc = p.team ? logoNeedsDisc(p.team) : false;
  const nameForms = p.isDef ? [p.fullName, p.team ?? p.fullName] : [p.fullName, p.shortName];
  return (
    <div className={cn("relative text-white", className)} style={{ backgroundColor: fill }}>
      {top}
      <div className="relative px-4 pb-3">
        <p className="truncate text-callout text-white/[0.84]">
          <OwnerLine head={head} />
        </p>
        <BandName as={heading} id={nameId} full={nameForms[0]!} short={nameForms[1]!} className="mt-0.5 pr-[100px] text-white min-[400px]:pr-[0.08em]" />
        <div className="relative z-[1] mt-2 flex h-12 items-center gap-3 pr-[150px] max-[359px]:pr-[110px]">
          <span className={cn("grid h-12 w-12 shrink-0 place-items-center", disc && "rounded-full bg-white")}>
            {p.team ? <NflLogo abbr={p.team} size={disc ? 36 : 46} /> : <span className="h-10 w-10 rounded-full bg-white/20" />}
          </span>
          <span aria-hidden className="h-12 w-px shrink-0 bg-white/35" />
          <div className="min-w-0 text-subhead leading-4 text-white/[0.84]">
            {/* the city, or the team code where the city and number do not fit (360px: "PHI • #26") */}
            <FitText className="font-semibold text-white" forms={teamLineForms(p)} />
            <div className="truncate">
              Position: <b className="font-semibold text-white">{p.pos}</b>
            </div>
            <div className="truncate">
              Bye Week: <b className="font-semibold text-white">{head.byeWeek ?? "–"}</b>
            </div>
          </div>
        </div>
        <Watermark pos={p.pos} alone={p.isDef} />
        <BandPhoto key={p.id} head={head} />
      </div>
      {tabs}
    </div>
  );
}

/** The tab strip on the band (also the sticky strip once the card scrolls). */
export function CardTabs({ tab, onTab, fill, idBase, className }: { tab: CardTab; onTab: (t: CardTab) => void; fill: string; idBase: string; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => {
    const n = CARD_TABS.length;
    const j = ((i % n) + n) % n;
    refs.current[j]?.focus();
    onTab(CARD_TABS[j]!.key);
  };
  const at = CARD_TABS.findIndex((t) => t.key === tab);
  return (
    <div role="tablist" aria-label="Player card" className={cn("scroll-thin flex h-11 items-stretch overflow-x-auto px-2 text-white", className)} style={{ backgroundColor: fill }}>
      {CARD_TABS.map((t, i) => {
        const on = t.key === tab;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${idBase}-tab-${t.key}`}
            aria-selected={on}
            aria-controls={`${idBase}-panel`}
            tabIndex={on ? 0 : -1}
            onClick={() => onTab(t.key)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") (e.preventDefault(), move(at + 1));
              else if (e.key === "ArrowLeft") (e.preventDefault(), move(at - 1));
              else if (e.key === "Home") (e.preventDefault(), move(0));
              else if (e.key === "End") (e.preventDefault(), move(CARD_TABS.length - 1));
            }}
            className={cn(
              "relative flex shrink-0 grow items-center justify-center whitespace-nowrap px-2.5 font-voice uppercase text-tab transition-colors duration-press active:opacity-60",
              on ? "text-white" : "text-white/[0.84]",
            )}
          >
            {t.label}
            {/* white plays the accent on the band */}
            <span aria-hidden className={cn("absolute inset-x-2 bottom-0 h-[3px] rounded-t-sm", on ? "bg-white" : "bg-transparent")} />
          </button>
        );
      })}
    </div>
  );
}
