"use client";
// The Moves page head (Press Box P1b; spec-moves §2.2): the team name as a 22/26 italic caps title, with a hidden
// "Moves: " prefix and its manager's first name in front ("Marcus - Helmet to Helmet", docs/DESIGN.md §4.4), over ONE
// fact line that follows the segment (I-147):
//   Waivers "12th Priority · Claims Wed 3 AM · $93 Waiver Budget": the priority only when the waiver order decides
//           claims, the budget only in leagues that bid a waiver budget;
//   Trades  "Deadline Week 11 · $20 Cap Room · 25/27 Roster": while trading is shut, a lock and "Trading Closed" lead
//           instead (when it reopens follows from 640px; on phones it is in the line's title, the Trading Is Closed
//           sheet and the rules sheet).
// No team disc: the title is the team. The page builds the facts on the server (the run time is in the league time
// zone), so this client file only lays them out. Once the header scrolls under the phone top bar, the bar shows the
// segment's name ("Waivers" / "Trades").
import type { ReactNode } from "react";
import { TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { usePublishContext } from "@/components/ui/shell-context";
import { cn, fmtMoney } from "@/lib/utils";

export interface MovesHeaderTeam {
  id: string;
  name: string;
}

/** The Waivers segment's facts. */
export interface MovesWaiverFacts {
  /** the team's waiver priority as an ordinal ("12th"); null when the waiver order doesn't decide claims */
  priority: string | null;
  /** the next run in the league time zone ("Wed 3 AM"); null = no runs scheduled */
  run: string | null;
  /** the team's waiver budget (leagues that bid one); null = no budget in this league */
  budget: number | null;
  /** the league moved here without a known balance */
  budgetUnknown?: boolean;
}

/** The Trades segment's facts. */
export interface MovesTradeFacts {
  /** the league's trade window is open */
  open: boolean;
  /** trading is turned on in this league */
  enabled: boolean;
  /** the trade deadline week while the window is open in the regular season (else null) */
  deadlineWeek: number | null;
  /** when the window reopens, as a sentence piece ("reopens after Week 17"); null while open */
  reopen: string | null;
  /** the whole window line, for the title attribute ("Trading closed · reopens after Week 17") */
  line: string;
  /** cap room (negative = over the cap); null = no salary cap */
  cap: number | null;
  /** active roster count and the active limit; null = unknown */
  roster: { active: number; max: number } | null;
}

/** One fact: `text` from 390px (or everywhere), `short` below 390px, `wide` only from 640px. */
interface Fact {
  key: string;
  text: ReactNode;
  short?: ReactNode;
  wide?: boolean;
  /** plain words for the line's title attribute */
  plain: string;
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function waiverFacts(w: MovesWaiverFacts): Fact[] {
  const out: Fact[] = [];
  if (w.priority)
    out.push({
      key: "priority",
      text: (
        <>
          <b className="font-bold text-ink">{w.priority}</b> Priority
        </>
      ),
      plain: `${w.priority} Priority`,
    });
  out.push(w.run ? { key: "run", text: `Claims ${w.run}`, plain: `Claims ${w.run}` } : { key: "run", text: "No Runs Scheduled", plain: "No Runs Scheduled" });
  if (w.budget != null || w.budgetUnknown) {
    const amount = w.budgetUnknown ? "—" : fmtMoney(w.budget ?? 0);
    out.push({ key: "budget", text: `${amount} Waiver Budget`, short: `${amount} Budget`, plain: `${amount} Waiver Budget` });
  }
  return out;
}

function tradeFacts(t: MovesTradeFacts): Fact[] {
  const out: Fact[] = [];
  if (!t.open) {
    const head = t.enabled ? "Trading Closed" : "Trading Off";
    out.push({
      key: "window",
      text: (
        <>
          <Icon name="lock" size={13} className="mr-1 inline-block shrink-0 align-[-1px] text-muted" />
          <b className="font-bold text-ink">{head}</b>
        </>
      ),
      plain: head,
    });
    if (t.enabled && t.reopen) out.push({ key: "reopen", text: sentence(t.reopen), wide: true, plain: sentence(t.reopen) });
  } else if (t.deadlineWeek) {
    out.push({ key: "deadline", text: `Deadline Week ${t.deadlineWeek}`, plain: `Deadline Week ${t.deadlineWeek}` });
  }
  if (t.cap != null) {
    if (t.cap < 0) out.push({ key: "cap", text: <b className="font-bold text-loss">{fmtMoney(-t.cap)} Over the Cap</b>, plain: `${fmtMoney(-t.cap)} Over the Cap` });
    else out.push({ key: "cap", text: `${fmtMoney(t.cap)} Cap Room`, plain: `${fmtMoney(t.cap)} Cap Room` });
  }
  if (t.roster) out.push({ key: "roster", text: `${t.roster.active}/${t.roster.max} Roster`, plain: `${t.roster.active}/${t.roster.max} Roster` });
  return out;
}

export function MovesHeader({ team, seg, waivers, trades }: { team: MovesHeaderTeam; seg: "waivers" | "trades"; waivers: MovesWaiverFacts; trades: MovesTradeFacts | null }) {
  const titleRef = usePublishContext({ title: seg === "trades" ? "Trades" : "Waivers" });
  const facts = seg === "trades" && trades ? tradeFacts(trades) : waiverFacts(waivers);
  const title = seg === "trades" && trades ? [trades.line, ...facts.filter((f) => f.key !== "window" && f.key !== "reopen").map((f) => f.plain)].join(" · ") : facts.map((f) => f.plain).join(" · ");
  return (
    // mb-4: 16px to the tabs (the tabs' own 9px top margin collapses into it; I-014 block gaps 16/16/8/24)
    <header data-moves-header="" className="mb-4">
      <h1 ref={titleRef} className="truncate t-display-xs t-italic-pad text-ink">
        <span className="sr-only">Moves: </span>
        <TeamName team={team} />
      </h1>
      <p data-moves-facts={seg} className="mt-1 truncate t-status text-muted" title={title}>
        {facts.map((f, i) => (
          <span key={f.key} className={cn(f.wide && "hidden sm:inline")}>
            {i > 0 && " · "}
            {f.short ? (
              <>
                <span className="max-[389px]:hidden">{f.text}</span>
                <span className="hidden max-[389px]:inline">{f.short}</span>
              </>
            ) : (
              f.text
            )}
          </span>
        ))}
      </p>
    </header>
  );
}
