"use client";
// Trade value calculator: two teams (or free mode with any players / picks), contender / rebuild weighting, live
// per-asset values with component breakdowns, fairness meter and cap impact, then "Propose This Trade".
// Press Box (A4): the valuation settings are one "Values: Auto" row that opens a sheet with the four modes, Free Mode
// and the explanation (I-078); Clear lives in the floating bar on phones and in that row from lg. The sides and Result
// are a switch capsule under the Trades tabs (one underline strip per screen, OQ14) and every list is flat under a
// ruled head (I-077). Team selects use `.input-sm` (I-001), show the team name only (its record is on the facts line
// under it) and put your team under a "Your Team" group, never a "(you)" suffix (I-150). While trading is closed both
// Propose buttons are dimmed and the reason is said once, beside them (I-075); below lg the floating bar's button is the
// one primary button (I-156), and its verdict line opens Result.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Check, ChevronRight, Loader2, Lock, Plus, Search, Send, Trash2, X } from "lucide-react";
import { SectionBar, TeamName, buttonClass } from "@/components/ui/core";
import { Modal, SegmentedControl, Toggle } from "@/components/ui/client";
import { useTeamLabel } from "@/components/ui/manager-names";
import { InjuryLetter, PosPill } from "@/components/ui/fantasy";
import { cn } from "@/lib/utils";
import { fmtBudget } from "@/lib/ui/words";
import { fmtValue, type ValueMode } from "@/lib/value/model";
import { labelTeamText } from "@/lib/trades/format";
import type { AssetTeam, TradeRulesSummary } from "@/lib/trades/assets";
import { SideTab, TeamAssetsPanel } from "@/components/trades/team-assets-panel";
import { PreviewPanel, type PreviewResponse } from "@/components/trades/preview-panel";
import { TeamText, VerdictText } from "@/components/trades/value-display";

type Side = "A" | "B";
interface FreeAsset {
  key: string;
  type: "PLAYER" | "PICK" | "FAAB";
  id?: string;
  amount?: number;
  label: string;
  sub: string;
}
interface SearchHit {
  id: string;
  fullName: string;
  position: string;
  team: string | null;
  injuryStatus: string | null;
  age: number | null;
  salary: number | null;
  contractYears: number | null;
  fantasyTeam: { id: string; name: string; abbrev: string } | null;
  seasonPoints: number;
  value: number;
}

/** The four valuation modes as the sheet lists them: Title Case names and what each weighs. */
const MODES: { value: ValueMode; title: string; note: string }[] = [
  { value: "auto", title: "Auto", note: "Each team valued by its own outlook (contender / rebuild from standings)." },
  { value: "balanced", title: "Balanced", note: "Even weighting of now and later." },
  { value: "contender", title: "Win-Now", note: "Weights this season's production; picks and youth count less." },
  { value: "rebuild", title: "Rebuild", note: "Weights youth, long cheap contracts and picks." },
];
const modeOf = (m: ValueMode) => MODES.find((x) => x.value === m) ?? MODES[0]!;

export function TradeCalculator({ teams, myTeamId, rules }: { teams: AssetTeam[]; myTeamId: string | null; rules: TradeRulesSummary }) {
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const teamLabel = useTeamLabel();
  const [mode, setMode] = useState<ValueMode>("auto");
  const [free, setFree] = useState(false);
  const [valuesOpen, setValuesOpen] = useState(false);
  const [teamA, setTeamA] = useState<string>(myTeamId ?? teams[0]?.id ?? "");
  const [teamB, setTeamB] = useState<string>(teams.find((t) => t.id !== (myTeamId ?? teams[0]?.id))?.id ?? "");
  // team mode: what each team sends
  const [sendPlayers, setSendPlayers] = useState<Record<Side, Set<string>>>({ A: new Set(), B: new Set() });
  const [sendPicks, setSendPicks] = useState<Record<Side, Set<string>>>({ A: new Set(), B: new Set() });
  const [sendFaab, setSendFaab] = useState<Record<Side, number>>({ A: 0, B: 0 });
  // free mode: what each side receives
  const [freeAssets, setFreeAssets] = useState<Record<Side, FreeAsset[]>>({ A: [], B: [] });
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const resetTeamSide = (side: Side) => {
    setSendPlayers((p) => ({ ...p, [side]: new Set() }));
    setSendPicks((p) => ({ ...p, [side]: new Set() }));
    setSendFaab((p) => ({ ...p, [side]: 0 }));
  };

  const payload = useMemo(() => {
    if (free) {
      const assets = (["A", "B"] as Side[]).flatMap((side) =>
        freeAssets[side].map((a) => ({
          type: a.type,
          playerId: a.type === "PLAYER" ? a.id : null,
          pickId: a.type === "PICK" ? a.id : null,
          faabAmount: a.type === "FAAB" ? a.amount : null,
          fromTeamId: side === "A" ? "B" : "A",
          toTeamId: side,
        })),
      );
      return { free: true, mode, teamIds: ["A", "B"], assets, validate: false };
    }
    const assets = (["A", "B"] as Side[]).flatMap((side) => {
      const from = side === "A" ? teamA : teamB;
      const to = side === "A" ? teamB : teamA;
      return [
        ...[...sendPlayers[side]].map((id) => ({ type: "PLAYER" as const, playerId: id, fromTeamId: from, toTeamId: to })),
        ...[...sendPicks[side]].map((id) => ({ type: "PICK" as const, pickId: id, fromTeamId: from, toTeamId: to })),
        ...(sendFaab[side] > 0 ? [{ type: "FAAB" as const, faabAmount: sendFaab[side], fromTeamId: from, toTeamId: to }] : []),
      ];
    });
    return { free: false, mode, teamIds: [teamA, teamB], assets, validate: true };
  }, [free, mode, freeAssets, teamA, teamB, sendPlayers, sendPicks, sendFaab]);

  useEffect(() => {
    if (!payload.assets.length || (!payload.free && (!teamA || !teamB || teamA === teamB))) {
      setPreview(null);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoading(true);
      try {
        const res = await fetch("/api/trades/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), signal: ac.signal });
        if (res.ok) setPreview((await res.json()) as PreviewResponse);
      } catch (e) {
        if ((e as Error).name !== "AbortError") console.error(e);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [payload, teamA, teamB]);

  const toggleIn = (setter: typeof setSendPlayers, side: Side, id: string) =>
    setter((prev) => {
      const next = new Set(prev[side]);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { ...prev, [side]: next };
    });

  const proposeHref = (() => {
    if (free || !myTeamId || payload.assets.length === 0) return null;
    if (teamA !== myTeamId && teamB !== myTeamId) return null;
    const mySide: Side = teamA === myTeamId ? "A" : "B";
    const other: Side = mySide === "A" ? "B" : "A";
    const partner = mySide === "A" ? teamB : teamA;
    const players = [...sendPlayers.A, ...sendPlayers.B];
    const picks = [...sendPicks.A, ...sendPicks.B];
    const q = new URLSearchParams({ team: partner });
    if (players.length) q.set("player", players.join(","));
    if (picks.length) q.set("pick", picks.join(","));
    if (sendFaab[mySide]) q.set("faabSend", String(sendFaab[mySide]));
    if (sendFaab[other]) q.set("faabGet", String(sendFaab[other]));
    return `/trades/new?${q.toString()}`;
  })();
  // trading closed: Propose stays visible but dimmed, and the reason is said once beside it (I-075)
  const closed = !rules.windowOpen;

  const allPicks = useMemo(() => teams.flatMap((t) => t.picks.map((p) => ({ ...p, ownerName: teamLabel(t) }))), [teams, teamLabel]);
  const clearAll = () => {
    resetTeamSide("A");
    resetTeamSide("B");
    setFreeAssets({ A: [], B: [] });
  };

  const [seg, setSeg] = useState<"A" | "B" | "result">("A");
  const countSide = (side: Side) => (free ? freeAssets[side].length : sendPlayers[side].size + sendPicks[side].size + (sendFaab[side] > 0 ? 1 : 0));
  const sideTab = (side: Side) => {
    const tid = side === "A" ? teamA : teamB;
    return <SideTab teamId={free ? null : tid} mine={!free && tid === myTeamId} abbrev={teamById.get(tid)?.abbrev ?? side} count={countSide(side)} text={free ? `Side ${side} Gets` : undefined} />;
  };
  const showResult = () => {
    setSeg("result");
    document.getElementById("calc-steps")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const me = myTeamId ? teamById.get(myTeamId) : undefined;
  // the select names the team; its record leads the facts line right under it (TeamHeader hideName), so neither repeats
  const optionText = (x: AssetTeam) => teamLabel(x);
  const cur = modeOf(mode);

  return (
    <div className="space-y-3">
      {/* from lg to xl the rail is 300px so each side's list keeps a phone's width (V10) */}
      <div id="calc-steps" className="grid scroll-mt-3 gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          {/* the steps are a switch: the Trades tabs above are this screen's one underline strip (OQ14) */}
          <SegmentedControl
            full
            className="mb-3 lg:hidden"
            ariaLabel="Calculator steps"
            value={seg}
            onChange={setSeg}
            options={[
              { value: "A", label: sideTab("A") },
              { value: "B", label: sideTab("B") },
              { value: "result", label: "Result", fit: true },
            ]}
          />
          {/* the valuation settings as one row (I-078): the mode, Free Mode and the explanation are in its sheet */}
          <div className="mb-3 flex min-w-0 items-center gap-2 border-b border-line">
            <button
              type="button"
              onClick={() => setValuesOpen(true)}
              aria-haspopup="dialog"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2 text-left transition-colors hover:bg-sunken/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
            >
              <span className="t-label shrink-0 text-muted">Values:</span>
              <span className="min-w-0 truncate text-callout font-bold text-ink">
                {cur.title}
                {free ? " · Free Mode" : ""}
              </span>
              <ChevronRight size={16} className="ml-auto shrink-0 text-faint" aria-hidden />
            </button>
            {payload.assets.length > 0 && (
              <button type="button" className={buttonClass("ghost", "sm", "hidden shrink-0 text-muted lg:inline-flex")} onClick={clearAll}>
                <Trash2 size={15} aria-hidden /> Clear
              </button>
            )}
          </div>
          <div className={cn("grid gap-x-6 gap-y-3 lg:grid-cols-2", seg === "result" && "hidden lg:grid")}>
            {!free
              ? (["A", "B"] as Side[]).map((side) => {
                  const tid = side === "A" ? teamA : teamB;
                  const other = side === "A" ? teamB : teamA;
                  const t = teamById.get(tid);
                  const others = teams.filter((x) => x.id !== other && x.id !== myTeamId);
                  return (
                    <div key={side} role="region" aria-label={`${t ? teamLabel(t) : `Team ${side}`} sends`} className={cn("min-w-0 space-y-3", seg !== side && "hidden lg:block")}>
                      {/* from lg to xl the side columns are narrow (231px beside the label at 1024 cut "· 9–2"): the
                          label goes above the select there (a one-column grid keeps the select's 36px height), so every
                          team's name and record show in full */}
                      <label className="flex items-center gap-3 lg:max-xl:grid lg:max-xl:gap-1">
                        <span className="t-label shrink-0 text-muted">Team {side}</span>
                        <select
                          className="input input-sm min-w-0 flex-1 font-bold"
                          value={tid}
                          onChange={(e) => {
                            resetTeamSide(side);
                            if (side === "A") setTeamA(e.target.value);
                            else setTeamB(e.target.value);
                          }}
                        >
                          {/* a native option can't hold the YOU tag: your team leads under its own group (I-150) */}
                          {me && me.id !== other ? (
                            <>
                              <optgroup label="Your Team">
                                <option value={me.id}>{optionText(me)}</option>
                              </optgroup>
                              <optgroup label="Other Teams">
                                {others.map((x) => (
                                  <option key={x.id} value={x.id}>
                                    {optionText(x)}
                                  </option>
                                ))}
                              </optgroup>
                            </>
                          ) : (
                            others.map((x) => (
                              <option key={x.id} value={x.id}>
                                {optionText(x)}
                              </option>
                            ))
                          )}
                        </select>
                      </label>
                      {t && (
                        <TeamAssetsPanel
                          team={t}
                          isMe={t.id === myTeamId}
                          hideName
                          selectedPlayers={sendPlayers[side]}
                          selectedPicks={sendPicks[side]}
                          onTogglePlayer={(id) => toggleIn(setSendPlayers, side, id)}
                          onTogglePick={(id) => toggleIn(setSendPicks, side, id)}
                          faabAmount={sendFaab[side]}
                          onFaab={(n) => setSendFaab((p) => ({ ...p, [side]: n }))}
                          allowPicks={rules.picks}
                          allowFaab={rules.faab}
                          capEnabled={rules.capEnabled}
                        />
                      )}
                    </div>
                  );
                })
              : (["A", "B"] as Side[]).map((side) => (
                  <div key={side} role="region" aria-label={`Side ${side} gets`} className={cn("min-w-0", seg !== side && "hidden lg:block")}>
                    <FreeSide
                      side={side}
                      assets={freeAssets[side]}
                      picks={allPicks}
                      teams={teams}
                      allowFaab={rules.faab}
                      onAdd={(a) => setFreeAssets((p) => ({ ...p, [side]: p[side].some((x) => x.key === a.key) ? p[side] : [...p[side], a] }))}
                      onRemove={(key) => setFreeAssets((p) => ({ ...p, [side]: p[side].filter((x) => x.key !== key) }))}
                      taken={new Set([...freeAssets.A, ...freeAssets.B].map((a) => a.key))}
                    />
                  </div>
                ))}
          </div>
        </div>
        <aside aria-label="Result" className={cn("scroll-mt-3 space-y-3 lg:sticky lg:top-3 lg:block lg:max-h-[calc(100vh-1.5rem)] lg:self-start lg:overflow-y-auto", seg !== "result" && "hidden")}>
          {/* the closed window is said once, beside Propose below: it leaves the problem list (I-075) */}
          <PreviewPanel
            preview={preview}
            loading={loading}
            capEnabled={rules.capEnabled && !free}
            hide={[closed ? rules.windowReason : null]}
            emptyText={free ? "Add players, picks or waiver budget to each side." : "Pick what each team sends to compare values."}
          />
          {!free && (
            <div className="space-y-2">
              {/* below lg the floating bar's Propose is the one primary button (I-156) */}
              {proposeHref &&
                (closed ? (
                  <button type="button" disabled className={buttonClass("primary", "lg", "hidden w-full lg:inline-flex")}>
                    <Send size={16} aria-hidden /> Propose This Trade
                  </button>
                ) : (
                  <Link href={proposeHref} className={buttonClass("primary", "lg", "hidden w-full lg:inline-flex")}>
                    <Send size={16} aria-hidden /> Propose This Trade
                  </Link>
                ))}
              {closed ? (
                <p className="flex items-start gap-2 text-footnote text-muted">
                  <Lock size={14} className="mt-px shrink-0 text-warn" aria-hidden />
                  <span>{rules.windowReason ?? "Trading is closed right now."} You can still plan a deal here.</span>
                </p>
              ) : !proposeHref ? (
                <p className="flex items-center gap-2 text-footnote text-muted">
                  {myTeamId ? (
                    <>
                      <ArrowLeftRight size={14} className="shrink-0" aria-hidden /> Put your team on one side to turn this into an offer.
                    </>
                  ) : (
                    "Only managers with a team can propose trades."
                  )}
                </p>
              ) : null}
            </div>
          )}
          {loading && !preview && (
            <p className="flex items-center gap-2 text-footnote text-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden /> Calculating…
            </p>
          )}
        </aside>
      </div>
      {payload.assets.length > 0 && (
        <>
          <div aria-hidden className="h-20 lg:hidden" />
          <div
            role="region"
            aria-label="Calculator result"
            className="fixed inset-x-0 bottom-[calc(var(--tabbar-h)+0.5rem)] z-40 animate-rise pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:hidden"
          >
            <div className="mx-auto flex max-w-[1400px] items-center gap-2 rounded-2xl bg-raised px-3 py-2.5 shadow-pop">
              {/* the verdict while picking (FF-20): this line opens Result like See Result does */}
              <div
                className={cn("min-w-0 flex-1", seg !== "result" && "cursor-pointer")}
                onClick={seg !== "result" ? showResult : undefined}
              >
                {preview ? (
                  <VerdictText
                    verdict={preview.evaluation.verdict}
                    teams={preview.evaluation.teams.map((t) => ({ teamId: t.teamId, name: t.name, label: teamLabel({ id: t.teamId, name: t.name }) }))}
                    className={cn("text-callout font-semibold", VERDICT_TEXT[preview.evaluation.verdictTone])}
                  />
                ) : (
                  <div className="truncate text-callout font-semibold text-ink">{loading ? "Calculating…" : "—"}</div>
                )}
                {/* the closed window is said once, in the result beside Propose (I-075), not again in this bar */}
                <div className="truncate text-footnote text-muted">
                  {preview ? `Fairness ${Math.round(preview.evaluation.fairness * 100)}% · ` : ""}
                  {payload.assets.length} asset{payload.assets.length === 1 ? "" : "s"}
                </div>
              </div>
              <button type="button" onClick={clearAll} aria-label="Clear" title="Clear" className={buttonClass("ghost", "md", "w-11 shrink-0 px-0 text-muted sm:w-10")}>
                <Trash2 size={16} aria-hidden />
              </button>
              {seg !== "result" ? (
                <button type="button" onClick={showResult} className={buttonClass("primary", "md")}>
                  See Result
                </button>
              ) : proposeHref ? (
                closed ? (
                  <button type="button" disabled className={buttonClass("primary", "md")} title={rules.windowReason ?? "Trading Closed"}>
                    <Send size={15} aria-hidden /> Propose
                  </button>
                ) : (
                  <Link href={proposeHref} className={buttonClass("primary", "md")}>
                    <Send size={15} aria-hidden /> Propose
                  </Link>
                )
              ) : null}
            </div>
          </div>
        </>
      )}
      <Modal open={valuesOpen} onClose={() => setValuesOpen(false)} title="Values" subtitle="How the calculator weighs each side">
        <div role="radiogroup" aria-label="Valuation mode" className="-mx-1">
          {MODES.map((m) => {
            const on = m.value === mode;
            return (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setMode(m.value)}
                className="flex w-full items-start gap-3 border-b border-line px-1 py-3 text-left transition-colors hover:bg-sunken/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
              >
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-callout text-ink", on && "font-bold")}>{m.title}</span>
                  <span className="block text-footnote text-muted">{m.note}</span>
                </span>
                {on && <Check size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-callout font-bold text-ink">Free Mode</div>
            <p className="text-footnote text-muted">Any players or picks on either side, no cap checks.</p>
          </div>
          <Toggle
            checked={free}
            onChange={(v) => {
              setFree(v);
              setPreview(null);
            }}
            label={<span className="sr-only">Free Mode</span>}
          />
        </div>
      </Modal>
    </div>
  );
}

const VERDICT_TEXT = { fair: "text-win", slight: "text-warn", lopsided: "text-loss" } as const;

function FreeSide({
  side,
  assets,
  picks,
  teams,
  allowFaab,
  onAdd,
  onRemove,
  taken,
  className,
}: {
  side: Side;
  assets: FreeAsset[];
  picks: (AssetTeam["picks"][number] & { ownerName: string })[];
  /** every team, so a pick label's "(via Gridiron Gang)" gets its manager in front */
  teams: readonly AssetTeam[];
  allowFaab: boolean;
  onAdd: (a: FreeAsset) => void;
  onRemove: (key: string) => void;
  taken: Set<string>;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [pickId, setPickId] = useState("");
  const [faab, setFaab] = useState(0);
  const teamLabel = useTeamLabel();
  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/trades/search?q=${encodeURIComponent(q.trim())}`, { signal: ac.signal });
        if (res.ok) setHits(((await res.json()) as { players: SearchHit[] }).players);
      } catch {
        /* aborted */
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [q]);
  return (
    <SectionBar title={`Side ${side} Receives`} sticky={false} className={cn("flex min-w-0 flex-col", className)}>
      <div className="relative pt-2">
        <label className="relative block">
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input className="input input-sm pl-8" placeholder="Search any player…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Add a player to side ${side}`} />
          {searching && <Loader2 size={15} className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-muted" aria-hidden />}
        </label>
        {hits.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 divide-y divide-line overflow-y-auto rounded-tile bg-raised py-1 shadow-pop">
            {hits.map((h) => {
              const key = `P:${h.id}`;
              return (
                <li key={h.id}>
                  <button
                    type="button"
                    disabled={taken.has(key)}
                    className="flex min-h-[52px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-sunken disabled:opacity-dim"
                    onClick={() => {
                      onAdd({ key, type: "PLAYER", id: h.id, label: h.fullName, sub: `${h.position === "DEF" ? "DST" : h.position} ${h.team ?? "FA"}${h.salary !== null ? ` · $${h.salary}×${h.contractYears}` : ""}${h.fantasyTeam ? ` · ${h.fantasyTeam.abbrev}` : " · free agent"}` });
                      setQ("");
                      setHits([]);
                    }}
                  >
                    <PosPill pos={h.position} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5 text-headline text-ink">
                        <span className="truncate">{h.fullName}</span> <InjuryLetter status={h.injuryStatus} className="text-footnote" />
                      </span>
                      <span className="flex min-w-0 items-baseline text-footnote text-muted">
                        <span className="shrink-0 whitespace-pre">{h.team ?? "FA"} · </span>
                        {h.fantasyTeam ? <TeamName team={h.fantasyTeam} className="font-medium" /> : <span className="min-w-0 truncate">Free agent</span>}
                        {h.salary !== null && <span className="shrink-0 whitespace-pre">{` · $${h.salary} × ${h.contractYears}y`}</span>}
                      </span>
                    </span>
                    <span className="t-figure shrink-0 text-figure text-ink">{fmtValue(h.value)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line py-2">
        <select className="input input-sm min-w-0 flex-1" value={pickId} onChange={(e) => setPickId(e.target.value)} aria-label="Draft pick">
          <option value="">Add a draft pick…</option>
          {picks.map((p) => (
            <option key={p.id} value={p.id} disabled={taken.has(`K:${p.id}`)}>
              {labelTeamText(p.label, teams, teamLabel)} — {p.ownerName} · {fmtValue(p.value)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!pickId}
          className={buttonClass("secondary", "sm")}
          onClick={() => {
            const p = picks.find((x) => x.id === pickId);
            if (p) onAdd({ key: `K:${p.id}`, type: "PICK", id: p.id, label: p.label, sub: `${p.pickInRound ? "Pick" : "Proj."} ${p.slotLabel}` });
            setPickId("");
          }}
        >
          <Plus size={15} aria-hidden /> Pick
        </button>
        {allowFaab && (
          <span className="flex w-full items-center gap-2 sm:w-auto">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              className="input input-sm min-w-0 flex-1 text-right sm:w-28 sm:flex-none"
              value={faab || ""}
              placeholder="$ Budget"
              onChange={(e) => setFaab(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              aria-label="Waiver budget amount"
            />
            <button
              type="button"
              disabled={!faab || taken.has(`F:${side}`)}
              className={buttonClass("secondary", "sm")}
              onClick={() => {
                onAdd({ key: `F:${side}`, type: "FAAB", amount: faab, label: fmtBudget(faab), sub: "Waiver budget dollars" });
                setFaab(0);
              }}
            >
              <Plus size={15} aria-hidden /> Budget
            </button>
          </span>
        )}
      </div>
      <ul>
        {assets.map((a) => (
          <li key={a.key} className="flex min-h-[52px] items-center gap-3 border-b border-line py-1.5">
            <span className="min-w-0 flex-1">
              {a.type === "PICK" ? <TeamText text={a.label} teams={teams} className="text-headline text-ink" /> : <span className="block truncate text-headline text-ink">{a.label}</span>}
              <span className="block truncate text-footnote text-muted">{a.sub}</span>
            </span>
            <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-loss" aria-label={`Remove ${a.label}`} onClick={() => onRemove(a.key)}>
              <X size={16} aria-hidden />
            </button>
          </li>
        ))}
        {!assets.length && <li className="border-b border-line py-6 text-center text-footnote text-muted">Search players or add picks or waiver budget.</li>}
      </ul>
    </SectionBar>
  );
}
