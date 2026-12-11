"use client";
// OwnerWordText (S4-A owner words, src/components/players/owner-word.tsx): line 2's "whose is he?" word, measured so a
// cut word takes a shorter form instead of losing its end. Another team's full word is its name with the manager's
// first name in front ("· Avery - Gridiron Gang", the kit's TeamName, docs/DESIGN.md §4.4); its short form is the
// team code.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TeamName } from "@/components/ui/core";
import { YouTag } from "@/components/ui/fantasy";
import { useManagerFirstName } from "@/components/ui/manager-names";
import { teamLabel } from "@/lib/manager-label";
import type { OwnerWord } from "@/lib/players/logic";
import { cn } from "@/lib/utils";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** One way to write the word: "· {label}" (no label = the bare "·"; null = no dot either) and the YOU tag or not. */
interface Form {
  label: string | null;
  you: boolean;
  /** the label is the owning team's full name: written as a TeamName (the manager's first name in front) */
  team?: boolean;
}

/**
 * The forms to try, longest first. Another team / a claim / a free agent: the full word, then its short form (the last
 * form truncates if even that is too wide). Your own team: "· CODE YOU", then "· YOU", then "YOU": the code is the
 * part that gives way, since YOU already says whose he is, so neither the code nor the tag is ever cut mid-word.
 */
function formsFor(word: OwnerWord, short: boolean): Form[] {
  if (word.you)
    return [
      { label: word.short, you: true },
      { label: "", you: true },
      { label: null, you: true },
    ];
  if (short || word.text === word.short) return [{ label: word.short, you: false }];
  return [
    { label: word.text, you: false, team: word.kind === "team" && !!word.teamId },
    { label: word.short, you: false },
  ];
}

const dotText = (label: string) => (label ? `· ${label}` : "·");

/**
 * "· AAA YOU" / "· Team B" / "· Waivers · Clears Sat" / "· Free agent": after the NFL team and the injury letter on
 * line 2. It grows into the rest of the line; when a form would not fit there (measured, so it follows the real width
 * at any screen size), it takes the next shorter one instead of cutting it mid-word.
 */
export function OwnerWordText({ word, short, className }: { word: OwnerWord; short?: boolean; className?: string }) {
  const forms = formsFor(word, !!short);
  // the manager's first name: the word's own (the loader's), else the league map by team; part of the full form's
  // width, so a new one re-measures
  const looked = useManagerFirstName(word.teamId);
  const first = word.manager !== undefined ? word.manager : looked;
  const key = `${forms.map((f) => `${f.label ?? "∅"}|${f.you ? 1 : 0}`).join("/")}|${first ?? ""}`;
  /** a form's words after the dot: another team's full name is a TeamName ("· Avery - Gridiron Gang") */
  const words = (f: Form) =>
    f.team && f.label && word.teamId ? (
      <>
        {"· "}
        <TeamName team={{ id: word.teamId, name: f.label }} manager={first} className="font-medium" />
      </>
    ) : (
      f.label != null && dotText(f.label)
    );
  // the tooltip names the team in full ("Avery - Gridiron Gang"); claims and free agents keep their words
  const owned = word.kind === "team" || word.kind === "mine";
  const title = owned ? teamLabel(word.text, first) : word.text;
  const box = useRef<HTMLSpanElement>(null);
  const probes = useRef<(HTMLSpanElement | null)[]>([]);
  const [pick, setPick] = useState(0);
  useIsoLayoutEffect(() => {
    const el = box.current;
    if (!el || forms.length < 2) {
      setPick(0);
      return;
    }
    const measure = () => {
      const room = el.clientWidth + 0.5;
      let i = 0;
      // every form but the last has a probe; the last one is what is left when none of them fits
      while (i < forms.length - 1) {
        const p = probes.current[i];
        if (!p || p.offsetWidth <= room) break;
        i++;
      }
      setPick(i);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // a probe's width changes when the web font arrives
    for (const p of probes.current.slice(0, forms.length - 1)) if (p) ro.observe(p);
    return () => ro.disconnect();
    // `key` stands for `forms`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const form = forms[Math.min(pick, forms.length - 1)];
  return (
    <span ref={box} className={cn("relative flex min-w-0 flex-1 items-center overflow-hidden", className)} title={word.you ? `${title} (your team)` : title}>
      {forms.slice(0, -1).map((f, i) => (
        <span
          key={i}
          ref={(n) => {
            probes.current[i] = n;
          }}
          aria-hidden
          className="invisible absolute left-0 top-0 w-max whitespace-nowrap"
        >
          {words(f)}
          {f.you && <YouTag className={f.label != null ? "ml-1" : "ml-0"} />}
        </span>
      ))}
      {form.label != null && <span className="truncate">{words(form)}</span>}
      {form.you && <YouTag className={form.label != null ? "ml-1" : "ml-0"} />}
    </span>
  );
}
