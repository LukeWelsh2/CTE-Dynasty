"use client";
// One team's tradable assets (players, rookie picks, waiver budget) as tappable rows, for the trade builder and the
// calculator. Press Box (A4), flat with no card around the lists (I-077): the team line (logo; the name in the headline
// role with the YOU tag on your own team, never link blue, I-158; one facts line under it: record · outlook · cap room
// · roster · budget, I-076), then ruled SectionBar heads over hairline rows: Players (with the filter row), Draft Picks,
// Waiver Budget. Each row is one tap target (check circle · headshot · name / position + team + contract · value); a
// selected row tints accent; destination and salary-retention pickers appear under a selected row. Compact selects use
// `.input-sm` (I-001); theme tokens only.
import { useMemo, useState } from "react";
import { Check, Lock, Search } from "lucide-react";
import { Badge, BarCount, SectionBar, TeamLogo, TeamName, YouTag } from "@/components/ui/core";
import { useManagerFirstName, useTeamLabel } from "@/components/ui/manager-names";
import { HeadshotBadge, InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { FabIcon, PickIcon } from "@/components/trades/trade-card";
import { cn, fmtMoney } from "@/lib/utils";
import { OUTLOOK_LABEL, fmtValue } from "@/lib/value/model";
import type { AssetTeam } from "@/lib/trades/assets";
import { labelTeamText } from "@/lib/trades/format";
import { rosterStatusWord } from "@/lib/waivers/tx-logic";

export interface Destination {
  id: string;
  name: string;
}

/**
 * The team line over a side: logo, the name (YOU tag on your own team) and one facts line — record · outlook · cap room
 * · roster · budget (the three figures folded into a line so the first asset row is on the first phone screen, I-076).
 * `hideName`: a team select right above already names the team (the calculator, V9), so the line is the crest, the YOU
 * tag and the facts.
 */
export function TeamHeader({ team, isMe, compact, capEnabled = false, faab = false, hideName = false }: { team: AssetTeam; isMe?: boolean; compact?: boolean; capEnabled?: boolean; faab?: boolean; hideName?: boolean }) {
  const teamLabel = useTeamLabel();
  const full = team.roster.active >= team.roster.max;
  const facts = [
    capEnabled ? { key: "cap", text: `${fmtMoney(team.cap.space)} cap room`, tone: team.cap.space < 0 ? "font-bold text-loss" : "" } : null,
    { key: "roster", text: `${team.roster.active}/${team.roster.max} roster`, tone: full ? "font-bold text-warn" : "" },
    faab ? { key: "budget", text: `${fmtMoney(team.faabBalance)} budget`, tone: "" } : null,
  ].filter((f): f is { key: string; text: string; tone: string } => f !== null);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <TeamLogo team={team} size={compact ? 32 : 40} />
      <div className="min-w-0 flex-1">
        {!hideName && (
          <div className="flex min-w-0 items-center text-headline text-ink">
            <TeamName team={team} title={teamLabel(team)} />
            {isMe && <YouTag />}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-footnote text-muted">
          {hideName && isMe && <YouTag className="ml-0" />}
          <span className="numeral">{team.record}</span>
          <Badge tone={team.outlook === "contender" ? "green" : "neutral"}>{OUTLOOK_LABEL[team.outlook]}</Badge>
          {/* cap room · roster · budget: each fact keeps its words together and carries the "·" after it, so a narrow
              side (a phone, a 1024 column, a 3-team column) wraps between facts, never cuts one and never starts a
              line with "·" */}
          <span className="numeral min-w-0">
            {facts.map((f, i) => (
              <span key={f.key}>
                <span className="whitespace-nowrap">
                  <span className={f.tone || undefined}>{f.text}</span>
                  {i < facts.length - 1 && " ·"}
                </span>
                {i < facts.length - 1 && " "}
              </span>
            ))}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * A side's step tab (the builder's and the calculator's underline tabs): "You Send" / "Chris Sends" (the manager's first
 * name, else the team abbreviation), or `text` (the calculator's free mode, "Side A Gets"), with the side's selected
 * count in a pill that stays visible when a long name is cut.
 */
export function SideTab({ teamId, mine, abbrev, count, text }: { teamId?: string | null; mine?: boolean; abbrev?: string; count: number; text?: string }) {
  const first = useManagerFirstName(teamId);
  return (
    <span className="flex min-w-0 items-center justify-center gap-1.5">
      <span className="min-w-0 truncate">{text ?? (mine ? "You Send" : `${first ?? abbrev ?? "?"} Sends`)}</span>
      {count > 0 && (
        // bg-meter reads on the white strip, on the grey switch track and on the switch's thumb alike
        <span className="numeral inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-meter px-1 text-badge font-bold text-ink" aria-label={`${count} selected`}>
          {count}
        </span>
      )}
    </span>
  );
}

/** Round check (24px) that reads selected / not selected. */
function CheckDot({ on, disabled }: { on: boolean; disabled?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors",
        // brand-600 is the same blue in both themes: white clears 5.41:1 on it (the dark accent gave 2.81, S4)
        on ? "bg-brand-600 text-white" : "shadow-[inset_0_0_0_1.5px_rgb(var(--c-ink)/0.25)]",
        disabled && "opacity-dim",
      )}
    >
      {on && <Check size={14} strokeWidth={3} />}
    </span>
  );
}

const ROW = "flex w-full items-center gap-3 px-2 py-2 text-left transition-colors hover:bg-sunken/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50";

export function TeamAssetsPanel({
  team,
  isMe,
  selectedPlayers,
  selectedPicks,
  onTogglePlayer,
  onTogglePick,
  faabAmount,
  onFaab,
  destinations,
  destinationOf,
  onDestination,
  allowPicks,
  allowFaab,
  capEnabled,
  className,
  panelProps,
  compact,
  retainMax = 0,
  retainOf,
  onRetain,
  lockedPickSeasons,
  hideName,
}: {
  team: AssetTeam;
  isMe?: boolean;
  /** a team select right above names the team: the team line shows the crest, YOU and the facts only (V9) */
  hideName?: boolean;
  selectedPlayers: Set<string>;
  selectedPicks: Set<string>;
  onTogglePlayer: (id: string) => void;
  onTogglePick: (id: string) => void;
  faabAmount: number;
  onFaab: (amount: number) => void;
  /** for multi-team trades: where each selected asset goes */
  destinations?: Destination[];
  destinationOf?: (key: string) => string | undefined;
  onDestination?: (key: string, teamId: string) => void;
  allowPicks: boolean;
  allowFaab: boolean;
  capEnabled: boolean;
  className?: string;
  /** the builder's step tabs: this side is the tab panel of its tab (`tabPanelProps`) */
  panelProps?: { role: "tabpanel"; id: string; "aria-labelledby": string };
  /** narrow column (3-team trades): hide the points line */
  compact?: boolean;
  /** salary retention (settings.trades.salaryRetentionMaxPercent): max %, current % per player, setter */
  retainMax?: number;
  retainOf?: (playerId: string) => number;
  onRetain?: (playerId: string, pct: number) => void;
  /**
   * pick seasons that can't be traded right now (TradeRulesSummary.lockedPickSeasons: their rookie draft is under way):
   * those picks are shown disabled with the reason; one that is already selected can still be removed
   */
  lockedPickSeasons?: readonly { season: number; reason: string }[];
}) {
  const [q, setQ] = useState("");
  const [pos, setPos] = useState("ALL");
  const teamLabel = useTeamLabel();
  const positions = useMemo(() => ["ALL", ...new Set(team.players.map((p) => p.position))], [team.players]);
  const players = team.players.filter((p) => (pos === "ALL" || p.position === pos) && (!q || p.fullName.toLowerCase().includes(q.toLowerCase())));
  const filtered = pos !== "ALL" || !!q;
  const pickLock = new Map((lockedPickSeasons ?? []).map((l) => [l.season, l.reason]));
  const lockedHere = [...new Set(team.picks.filter((p) => pickLock.has(p.season)).map((p) => p.season))].sort((a, b) => a - b);
  const retainSteps = retainMax > 0 ? [...new Set([...Array.from({ length: Math.floor(retainMax / 5) + 1 }, (_, i) => i * 5), retainMax])].sort((a, b) => a - b) : [];
  const selectCls = "input input-sm w-auto min-w-0";
  const retain = (p: { id: string; salary: number; fullName: string }) =>
    retainSteps.length > 1 && onRetain ? (
      <label className="flex min-w-0 items-center gap-2 text-footnote text-muted">
        <span className="shrink-0">Keep paying</span>
        <select aria-label={`Salary ${team.name} keeps paying for ${p.fullName}`} className={selectCls} value={retainOf?.(p.id) ?? 0} onChange={(e) => onRetain(p.id, Number(e.target.value))}>
          {retainSteps.map((pct) => (
            <option key={pct} value={pct}>
              {pct ? `${pct}% ($${Math.round((p.salary * pct) / 100)})` : "0%"}
            </option>
          ))}
        </select>
      </label>
    ) : null;
  const dest = (key: string) =>
    destinations && destinations.length > 1 && onDestination ? (
      <label className="flex min-w-0 items-center gap-2 text-footnote text-muted">
        <span className="shrink-0">Send to</span>
        <select aria-label="Send to" className={selectCls} value={destinationOf?.(key) ?? destinations[0]!.id} onChange={(e) => onDestination(key, e.target.value)}>
          {destinations.map((d) => (
            <option key={d.id} value={d.id}>
              {teamLabel(d)}
            </option>
          ))}
        </select>
      </label>
    ) : null;

  return (
    <section className={cn("flex min-w-0 flex-col", className)} aria-label={`${teamLabel(team)} assets`} {...panelProps}>
      <header className="pb-3">
        <TeamHeader team={team} isMe={isMe} capEnabled={capEnabled} faab={allowFaab} hideName={hideName} />
      </header>
      <SectionBar title="Players" value={filtered ? <BarCount shown={players.length} total={team.players.length} /> : undefined}>
        <div className="flex items-center gap-2 border-b border-line py-2">
          <label className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
            <input className="input input-sm pl-8" placeholder="Filter players" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Filter ${team.name} players`} />
          </label>
          <select className={cn(selectCls, "w-[5.5rem] shrink-0")} value={pos} onChange={(e) => setPos(e.target.value)} aria-label="Position">
            {positions.map((p) => (
              <option key={p} value={p}>
                {p === "ALL" ? "All" : p === "DEF" ? "DST" : p}
              </option>
            ))}
          </select>
        </div>
        <ul className="scroll-thin lg:max-h-[460px] lg:overflow-y-auto">
          {players.map((p) => {
            const on = selectedPlayers.has(p.id);
            const extra = on ? [dest(`P:${p.id}`), retain(p)].filter(Boolean) : [];
            return (
              <li key={p.id} className={cn("border-b border-line", on && "bg-accent/[0.07]")}>
                <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${p.fullName}`} onClick={() => onTogglePlayer(p.id)} className={cn(ROW, "min-h-[60px]")}>
                  <CheckDot on={on} />
                  <HeadshotBadge player={{ id: p.id, fullName: p.fullName, position: p.position }} nflTeam={p.nflTeam} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-headline text-ink" title={p.fullName}>
                        {p.fullName}
                      </span>
                      <InjuryLetter status={p.injuryStatus} className="text-footnote" />
                    </span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                      <PosPill pos={p.position} />
                      <span className="min-w-0 truncate">
                        {p.position === "DEF" ? "" : `${p.nflTeam ?? "FA"} · `}
                        <span className="numeral font-medium text-ink">
                          ${p.salary} · {p.contractYears}y
                        </span>
                        {p.age ? ` · ${p.age}y old` : ""}
                      </span>
                      {p.rosterStatus !== "ACTIVE" && <Badge tone={p.rosterStatus === "IR" ? "red" : "amber"}>{rosterStatusWord(p.rosterStatus)}</Badge>}
                      {p.isRookieContract && <Badge tone="green">R</Badge>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="t-figure block text-figure text-ink">{fmtValue(p.value)}</span>
                    {!compact && <span className="numeral block text-footnote text-muted">{p.ppg} ppg</span>}
                  </span>
                </button>
                {extra.length > 0 && <div className="flex flex-wrap gap-x-4 gap-y-2 pb-2.5 pl-[3.25rem] pr-2">{extra}</div>}
              </li>
            );
          })}
          {!players.length && <li className="border-b border-line px-2 py-5 text-center text-footnote text-muted">No players match.</li>}
        </ul>
      </SectionBar>
      {allowPicks && (
        <SectionBar title="Draft Picks" className="mt-4">
          {lockedHere.map((season) => (
            <p key={season} className="flex items-start gap-1.5 border-b border-line px-2 py-2 text-footnote text-ink">
              <Lock size={13} className="mt-[2px] shrink-0 text-warn" aria-hidden />
              {pickLock.get(season)}
            </p>
          ))}
          {team.picks.length ? (
            <ul>
              {team.picks.map((pk) => {
                const on = selectedPicks.has(pk.id);
                const lock = pickLock.get(pk.season);
                const disabled = !!lock && !on;
                const d = on ? dest(`K:${pk.id}`) : null;
                return (
                  <li key={pk.id} className={cn("border-b border-line", on && "bg-accent/[0.07]")}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      disabled={disabled}
                      title={lock}
                      aria-label={lock ? `${pk.shortLabel} (locked: ${lock})` : `Select ${pk.shortLabel}`}
                      onClick={() => onTogglePick(pk.id)}
                      className={cn(ROW, "min-h-[56px] disabled:cursor-not-allowed")}
                    >
                      <CheckDot on={on} disabled={disabled} />
                      <PickIcon round={pk.round} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className={cn("truncate text-headline", disabled ? "text-muted" : "text-ink")} title={labelTeamText(pk.label, [{ id: pk.originalTeamId, name: pk.originalTeamName }], teamLabel)}>
                            {pk.shortLabel}
                          </span>
                          {lock && <Lock size={13} className="shrink-0 text-warn" aria-hidden />}
                        </span>
                        <span className="block truncate text-footnote text-muted">{lock ? "Locked" : pk.pickInRound ? `Pick ${pk.slotLabel}` : `Projected ${pk.slotLabel}`}</span>
                      </span>
                      <span className="t-figure shrink-0 text-figure text-ink">{fmtValue(pk.value)}</span>
                    </button>
                    {d && <div className="pb-2.5 pl-[3.25rem] pr-2">{d}</div>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="border-b border-line px-2 py-3 text-footnote text-muted">No tradable picks.</p>
          )}
        </SectionBar>
      )}
      {allowFaab && (
        <SectionBar title="Waiver Budget" className="mt-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-2 py-3">
            <label className="flex items-center gap-3 text-callout">
              <FabIcon size={36} />
              <span className="font-bold text-ink">Send</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={team.faabBalance}
                className="input input-sm w-24 text-right"
                value={faabAmount || ""}
                placeholder="0"
                onChange={(e) => onFaab(Math.max(0, Math.min(team.faabBalance, Math.floor(Number(e.target.value) || 0))))}
                aria-label={`Waiver budget dollars ${team.name} sends`}
              />
              <span className="numeral text-footnote text-muted">of {fmtMoney(team.faabBalance)}</span>
            </label>
            {faabAmount > 0 && dest(`F:${team.id}`)}
          </div>
        </SectionBar>
      )}
    </section>
  );
}
