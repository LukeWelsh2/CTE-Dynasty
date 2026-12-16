"use client";
// Trade builder: pick partner team(s), select players / rookie picks / waiver budget on each side, live validation and
// valuation, required drops, message, then propose (or counter).
// Press Box (A4): a compact "Trade With" row (no card) so the first asset row is on the first phone screen, with Add
// Team as a row under the asset lists (I-076); "Choose a Partner" is a flat ruled list (I-077); the sides and Review are
// underline tabs, "You Send · Chris Sends · Review" (P4.14, I-085). Trading closed is said once, by the trading window
// line above the builder (I-075): the window reason is left out of the deal problems and the issue count, and the
// floating bar reads "Trading Closed" with Send dimmed. On phones and tablets the floating bar is the one primary
// button; the in-page submit shows from lg, where that bar is not used (I-156).
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge, BarTotal, SectionBar, TeamLogo, TeamName, buttonClass } from "@/components/ui/core";
import { SegmentedControl, tabPanelProps } from "@/components/ui/client";
import { useTeamLabel } from "@/components/ui/manager-names";
import { cn, fmtMoney } from "@/lib/utils";
import { OUTLOOK_LABEL, fmtValue } from "@/lib/value/model";
import type { AssetTeam, TradeRulesSummary } from "@/lib/trades/assets";
import { proposeTradeAction } from "@/lib/trades/actions";
import { SideTab, TeamAssetsPanel } from "@/components/trades/team-assets-panel";
import { PreviewPanel, type PreviewResponse } from "@/components/trades/preview-panel";
import { VerdictText } from "@/components/trades/value-display";

export interface BuilderAsset {
  type: "PLAYER" | "PICK";
  id: string;
  fromTeamId: string;
  toTeamId: string;
}

export interface BuilderInitial {
  partners: string[];
  assets: BuilderAsset[];
  faab: { fromTeamId: string; toTeamId: string; amount: number }[];
  message?: string;
  /** playerId -> % of salary the sending team keeps paying */
  retention?: Record<string, number>;
}

const keyOf = (a: { type: string; id: string }) => (a.type === "PLAYER" ? `P:${a.id}` : `K:${a.id}`);

export function TradeBuilder({
  myTeamId,
  teams,
  rules,
  initial,
  counterOf,
  lockPartners,
}: {
  myTeamId: string;
  teams: AssetTeam[];
  rules: TradeRulesSummary;
  initial: BuilderInitial;
  counterOf?: string | null;
  lockPartners?: boolean;
}) {
  const router = useRouter();
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const [partners, setPartners] = useState<string[]>(initial.partners.filter((p) => teamById.has(p) && p !== myTeamId));
  const [assets, setAssets] = useState<Map<string, BuilderAsset>>(() => new Map(initial.assets.map((a) => [keyOf(a), a])));
  const [faab, setFaab] = useState<Map<string, { toTeamId: string; amount: number }>>(() => new Map(initial.faab.map((f) => [f.fromTeamId, { toTeamId: f.toTeamId, amount: f.amount }])));
  const [drops, setDrops] = useState<string[]>([]);
  const [retain, setRetain] = useState<Record<string, number>>(() => ({ ...(initial.retention ?? {}) }));
  const [message, setMessage] = useState(initial.message ?? "");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [mobileTeam, setMobileTeam] = useState<string>(myTeamId);
  const [pending, start] = useTransition();
  const abortRef = useRef<AbortController | null>(null);
  // the step tabs' ids: each side's panel and the review are tab panels (H32)
  const stepsId = useId();

  const teamIds = useMemo(() => [myTeamId, ...partners], [myTeamId, partners]);
  const otherTeams = teams.filter((t) => t.id !== myTeamId && !partners.includes(t.id));
  const canAddTeam = !lockPartners && partners.length + 1 < rules.maxTeams && otherTeams.length > 0;

  // drop assets of teams no longer in the trade
  useEffect(() => {
    setAssets((prev) => {
      const next = new Map([...prev].filter(([, a]) => teamIds.includes(a.fromTeamId)).map(([k, a]) => [k, teamIds.includes(a.toTeamId) ? a : { ...a, toTeamId: defaultDest(a.fromTeamId) }]));
      return next.size === prev.size && [...next].every(([k, a]) => prev.get(k)?.toTeamId === a.toTeamId) ? prev : next;
    });
    setFaab((prev) => new Map([...prev].filter(([from]) => teamIds.includes(from)).map(([from, f]) => [from, teamIds.includes(f.toTeamId) ? f : { ...f, toTeamId: defaultDest(from) }])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamIds.join(",")]);

  function defaultDest(fromTeamId: string): string {
    if (fromTeamId !== myTeamId) return myTeamId;
    return partners[0] ?? myTeamId;
  }

  const assetList = useMemo(() => {
    const list: { type: "PLAYER" | "PICK" | "FAAB"; playerId?: string; pickId?: string; faabAmount?: number; retainPercent?: number; fromTeamId: string; toTeamId: string }[] = [];
    for (const a of assets.values())
      list.push({
        type: a.type,
        ...(a.type === "PLAYER" ? { playerId: a.id, ...(rules.retainMax > 0 && retain[a.id] ? { retainPercent: retain[a.id] } : {}) } : { pickId: a.id }),
        fromTeamId: a.fromTeamId,
        toTeamId: a.toTeamId,
      });
    for (const [from, f] of faab) if (f.amount > 0 && f.toTeamId !== from) list.push({ type: "FAAB", faabAmount: f.amount, fromTeamId: from, toTeamId: f.toTeamId });
    return list;
  }, [assets, faab, retain, rules.retainMax]);

  // live preview (debounced)
  useEffect(() => {
    if (!partners.length || !assetList.length) {
      setPreview(null);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoading(true);
      try {
        const res = await fetch("/api/trades/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "auto", teamIds, assets: assetList, drops: { [myTeamId]: drops }, strictTeamId: myTeamId }),
          signal: ac.signal,
        });
        if (res.ok) setPreview((await res.json()) as PreviewResponse);
      } catch (e) {
        if ((e as Error).name !== "AbortError") console.error(e);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [assetList, drops, teamIds, partners.length, myTeamId]);

  const toggle = (type: "PLAYER" | "PICK", id: string, fromTeamId: string) =>
    setAssets((prev) => {
      const next = new Map(prev);
      const k = keyOf({ type, id });
      if (next.has(k)) next.delete(k);
      else next.set(k, { type, id, fromTeamId, toTeamId: defaultDest(fromTeamId) });
      return next;
    });

  const myImpact = preview?.validation?.impacts.find((i) => i.teamId === myTeamId);
  const dropsNeeded = myImpact?.dropsNeeded ?? 0;
  // what the trade rules say I must clear (TeamImpact.capOverBy: capLimit ceiling, capEnforcement BLOCK only)
  const capOver = myImpact?.capOverBy ?? 0;
  const me = teamById.get(myTeamId)!;
  const outgoingMine = new Set([...assets.values()].filter((a) => a.type === "PLAYER" && a.fromTeamId === myTeamId).map((a) => a.id));
  const dropCandidates = me.players.filter((p) => !outgoingMine.has(p.id)).sort((a, b) => a.value - b.value);
  const showDrops = dropsNeeded > 0 || capOver > 0 || drops.length > 0;
  // the closed window is said once, above the builder (I-075): it is not a deal problem, so it leaves the red list and
  // the issue count (Send stays dimmed through `rules.windowOpen`)
  const closed = !rules.windowOpen;
  const windowReason = closed ? rules.windowReason : null;
  const errors = (preview?.validation?.errors ?? []).filter((e) => e !== windowReason);
  const canSubmit = rules.windowOpen && partners.length > 0 && assetList.length > 0 && !loading && !!preview && errors.length === 0;

  const submit = () =>
    start(async () => {
      const res = await proposeTradeAction({
        proposerTeamId: myTeamId,
        teamIds,
        assets: assetList.map((a) => ({ type: a.type, playerId: a.playerId ?? null, pickId: a.pickId ?? null, faabAmount: a.faabAmount ?? null, retainPercent: a.retainPercent ?? null, fromTeamId: a.fromTeamId, toTeamId: a.toTeamId })),
        drops,
        message: message.trim() || undefined,
        counterOf: counterOf ?? null,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Trade offer sent");
      router.push(res.tradeId ? `/trades/${res.tradeId}` : "/moves?seg=trades&tab=sent");
    });

  const destinations = teamIds.map((id) => ({ id, name: teamById.get(id)?.name ?? id }));
  const teamLabel = useTeamLabel();
  const destFor = (fromTeamId: string) => destinations.filter((d) => d.id !== fromTeamId);
  const selectedCount = (teamId: string) => [...assets.values()].filter((a) => a.fromTeamId === teamId).length + ((faab.get(teamId)?.amount ?? 0) > 0 ? 1 : 0);

  // a partner removed / swapped while its side was showing: fall back to my side
  const seg = mobileTeam === "review" || teamIds.includes(mobileTeam) ? mobileTeam : myTeamId;
  const showSeg = (id: string) => (seg === id ? "" : "hidden lg:flex");
  const goReview = () => {
    setMobileTeam("review");
    document.getElementById("trade-steps")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const clearAll = () => {
    setAssets(new Map());
    setFaab(new Map());
    setDrops([]);
  };

  return (
    <div className="space-y-3">
      {/* partner selection: one compact row (the list below replaces it until a partner is picked) */}
      <div className={cn("flex min-w-0 items-center gap-2 border-b border-line pb-3", !partners.length && "hidden")}>
        <span className="t-label shrink-0 text-muted">Trade With</span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {partners.map((p, i) => (
            <span key={p} className="flex min-w-0 max-w-full flex-1 basis-[9rem] items-center gap-1 sm:flex-none">
              {lockPartners ? (
                (() => {
                  const t = teamById.get(p);
                  return t ? <TeamName team={t} title={teamLabel(t)} className="text-headline text-ink" /> : null;
                })()
              ) : (
                <select
                  className="input input-sm min-w-0 flex-1 font-bold sm:w-auto sm:flex-none"
                  value={p}
                  aria-label={`Trade partner ${i + 1}`}
                  onChange={(e) => setPartners((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                >
                  {[teamById.get(p)!, ...otherTeams].map((t) => (
                    <option key={t.id} value={t.id}>
                      {teamLabel(t)} ({t.record})
                    </option>
                  ))}
                </select>
              )}
              {!lockPartners && partners.length > 1 && (
                <button
                  type="button"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-loss"
                  aria-label={`Remove ${teamById.get(p)?.name}`}
                  onClick={() => setPartners((prev) => prev.filter((x) => x !== p))}
                >
                  <X size={16} />
                </button>
              )}
            </span>
          ))}
        </div>
        {/* from lg; below lg Clear sits in the floating bar, so the partner select keeps its width */}
        {assetList.length > 0 && (
          <button type="button" className={buttonClass("ghost", "sm", "hidden shrink-0 text-muted lg:inline-flex")} onClick={clearAll}>
            <Trash2 size={15} aria-hidden /> Clear
          </button>
        )}
      </div>

      {!partners.length && (
        <SectionBar title="Choose a Partner" value={<BarTotal label="Teams" value={otherTeams.length} />}>
          <ul className="lg:grid lg:grid-cols-2 lg:gap-x-6">
            {otherTeams.map((t) => (
              <li key={t.id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => setPartners([t.id])}
                  className="flex min-h-[68px] w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-sunken/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50"
                >
                  <TeamLogo team={t} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 text-headline text-ink">
                      <TeamName team={t} title={teamLabel(t)} />
                    </span>
                    {/* roster · budget move as one unit: on a phone they take their own line rather than being cut */}
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-footnote text-muted">
                      <span className="numeral shrink-0">{t.record}</span>
                      <Badge tone={t.outlook === "contender" ? "green" : "neutral"}>{OUTLOOK_LABEL[t.outlook]}</Badge>
                      <span className="numeral min-w-0 max-w-full truncate">
                        {t.roster.active}/{t.roster.max} roster
                        {rules.faab ? ` · ${fmtMoney(t.faabBalance)} budget` : ""}
                      </span>
                    </span>
                    {t.players[0] && (
                      <span className="mt-0.5 block truncate text-footnote text-muted" title={t.players.slice(0, 3).map((p) => p.fullName).join(", ")}>
                        Top: {t.players.slice(0, 3).map((p) => p.fullName).join(", ")}
                      </span>
                    )}
                  </span>
                  {rules.capEnabled && (
                    <span className="shrink-0 text-right">
                      <span className={cn("t-figure block text-figure", t.cap.space < 0 ? "text-loss" : "text-ink")}>{fmtMoney(t.cap.space)}</span>
                      <span className="t-label block text-muted">Cap Room</span>
                    </span>
                  )}
                  <ChevronRight size={16} className="-mr-1 shrink-0 text-faint" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </SectionBar>
      )}

      {partners.length > 0 && (
        <div id="trade-steps" className="grid scroll-mt-3 gap-x-6 gap-y-3 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="min-w-0">
            {/* phones / tablets: one side at a time, then the review */}
            <SegmentedControl
              variant="tabs"
              full
              className="mb-3 lg:hidden"
              ariaLabel="Trade steps"
              idBase={stepsId}
              value={seg}
              onChange={setMobileTeam}
              options={[
                ...teamIds.map((id) => ({
                  value: id,
                  label: <SideTab teamId={id} mine={id === myTeamId} abbrev={teamById.get(id)?.abbrev ?? "?"} count={selectedCount(id)} />,
                })),
                {
                  value: "review",
                  fit: true,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      Review
                      {errors.length > 0 && (
                        <span className="numeral inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-live-fill px-1 text-badge font-bold text-white" aria-label={`${errors.length} issue${errors.length === 1 ? "" : "s"}`}>
                          {errors.length}
                        </span>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <div className={cn("grid gap-x-6 gap-y-3", teamIds.length > 2 ? "lg:grid-cols-3" : "lg:grid-cols-2", seg === "review" && "hidden lg:grid")}>
              {teamIds.map((id) => {
                const t = teamById.get(id)!;
                const sel = [...assets.values()].filter((a) => a.fromTeamId === id);
                return (
                  <TeamAssetsPanel
                    key={id}
                    className={showSeg(id)}
                    panelProps={tabPanelProps(stepsId, id)}
                    team={t}
                    isMe={id === myTeamId}
                    selectedPlayers={new Set(sel.filter((a) => a.type === "PLAYER").map((a) => a.id))}
                    selectedPicks={new Set(sel.filter((a) => a.type === "PICK").map((a) => a.id))}
                    onTogglePlayer={(pid) => toggle("PLAYER", pid, id)}
                    onTogglePick={(pk) => toggle("PICK", pk, id)}
                    faabAmount={faab.get(id)?.amount ?? 0}
                    onFaab={(amount) =>
                      setFaab((prev) => {
                        const next = new Map(prev);
                        if (amount > 0) next.set(id, { toTeamId: prev.get(id)?.toTeamId ?? defaultDest(id), amount });
                        else next.delete(id);
                        return next;
                      })
                    }
                    destinations={teamIds.length > 2 ? destFor(id) : undefined}
                    destinationOf={(k) => (k.startsWith("F:") ? faab.get(id)?.toTeamId : assets.get(k)?.toTeamId)}
                    onDestination={(k, to) => {
                      if (k.startsWith("F:")) setFaab((prev) => new Map(prev).set(id, { ...(prev.get(id) ?? { amount: 0 }), toTeamId: to }));
                      else setAssets((prev) => new Map(prev).set(k, { ...prev.get(k)!, toTeamId: to }));
                    }}
                    allowPicks={rules.picks}
                    allowFaab={rules.faab}
                    capEnabled={rules.capEnabled}
                    compact={teamIds.length > 2}
                    retainMax={rules.retainMax}
                    retainOf={(pid) => retain[pid] ?? 0}
                    onRetain={(pid, pct) => setRetain((prev) => ({ ...prev, [pid]: pct }))}
                    lockedPickSeasons={rules.lockedPickSeasons}
                  />
                );
              })}
            </div>
            {/* a third team: a row under the asset lists (not the ⋯ menu, which is the app's overflow sheet) */}
            {canAddTeam && (
              <button
                type="button"
                onClick={() => setPartners((prev) => [...prev, otherTeams[0]!.id])}
                className={cn(
                  "mt-3 flex min-h-12 w-full items-center gap-3 border-b border-line px-2 py-2 text-left transition-colors hover:bg-sunken/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50",
                  seg === "review" && "hidden lg:flex",
                )}
              >
                <Plus size={18} className="shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-callout font-bold text-accent">Add Team</span>
                  <span className="block text-footnote text-muted">Up to {rules.maxTeams} teams in one trade</span>
                </span>
              </button>
            )}
          </div>

          <aside className={cn("space-y-3 lg:sticky lg:top-3 lg:block lg:max-h-[calc(100vh-1.5rem)] lg:self-start lg:overflow-y-auto", seg !== "review" && "hidden")} {...tabPanelProps(stepsId, "review")}>
            <PreviewPanel preview={preview} loading={loading} capEnabled={rules.capEnabled} hide={[windowReason]} emptyText="Pick what each team sends to see values, cap impact and any rule problems." />
            {showDrops && (
              <SectionBar title="Players You'll Drop" sticky={false} value={drops.length ? <BarTotal label="Dropping" value={drops.length} /> : undefined}>
                <p className="border-b border-line py-2 text-footnote text-muted">
                  {/* the preview already counts the drops picked so far: both figures are what's still missing */}
                  {dropsNeeded > 0 && `Your roster would be over the ${myImpact?.maxActive ?? rules.maxActive}-player limit — choose ${dropsNeeded} more to drop when the trade processes. `}
                  {capOver > 0 &&
                    `${
                      myImpact && myImpact.capLimit !== null && myImpact.capBefore > myImpact.capLimit
                        ? `You're already over the $${myImpact.capLimit} ${rules.capLimitLabel}, so the trade can't add to your payroll`
                        : `You'd be over the $${myImpact?.capLimit ?? rules.capLimit} ${rules.capLimitLabel}`
                    } — drops must free at least $${capOver}${drops.length ? " more" : ""} (dead money counts), or rework the deal.`}
                  {dropsNeeded <= 0 && capOver <= 0 && "These players are released when the trade completes."}
                </p>
                <ul className="scroll-thin max-h-72 overflow-y-auto">
                  {dropCandidates.map((p) => {
                    const on = drops.includes(p.id);
                    return (
                      <li key={p.id} className="border-b border-line">
                        {/* no row tint (only a picker's blue tint is allowed): the box is checked and the sub-line says so */}
                        <label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-2 py-2">
                          <input type="checkbox" className="h-5 w-5 shrink-0 accent-loss" checked={on} onChange={() => setDrops((d) => (d.includes(p.id) ? d.filter((x) => x !== p.id) : [...d, p.id]))} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-headline text-ink">{p.fullName}</span>
                            <span className="numeral block truncate text-footnote text-muted">
                              {on && <span className="font-bold text-loss">Will be dropped · </span>}
                              {p.position === "DEF" ? "DST" : p.position} · ${p.salary} · {p.contractYears}y
                            </span>
                          </span>
                          <span className="t-figure shrink-0 text-figure text-ink">{fmtValue(p.value)}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </SectionBar>
            )}
            <section className="card p-4">
              <label className="block">
                <span className="label">Message (optional)</span>
                <textarea className="input min-h-[80px]" maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Pitch your offer…" />
              </label>
              {/* below lg the floating bar's Send is the one primary button (I-156) */}
              <button type="button" disabled={!canSubmit || pending} onClick={submit} className={buttonClass("primary", "lg", "mt-3 hidden w-full lg:inline-flex")}>
                {pending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                {counterOf ? "Send Counter Offer" : "Propose Trade"}
              </button>
              {closed ? (
                // why the button is dimmed, beside it (lg); below lg the window line above the builder says it
                rules.windowReason && <p className="mt-2 hidden text-footnote text-muted lg:block">{rules.windowReason}</p>
              ) : (
                <p className="mt-2 text-footnote text-muted">
                  Expires in {rules.offerExpirationHours}h · {rules.reviewType === "NONE" ? "processes once everyone accepts" : rules.reviewType === "COMMISSIONER" ? "then commissioner approval" : `then a ${rules.reviewPeriodHours}h league vote`}
                </p>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* phones / tablets: floating summary bar above the tab bar */}
      {partners.length > 0 && assetList.length > 0 && (
        <>
          <div aria-hidden className="h-20 lg:hidden" />
          <div
            role="region"
            aria-label="Trade summary"
            className="fixed inset-x-0 bottom-[calc(var(--tabbar-h)+0.5rem)] z-40 animate-rise pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] lg:hidden"
          >
            <div className="mx-auto flex max-w-[1400px] items-center gap-2 rounded-2xl bg-raised px-3 py-2.5 shadow-pop">
              <div className="min-w-0 flex-1">
                {preview ? (
                  <VerdictText
                    verdict={preview.evaluation.verdict}
                    teams={preview.evaluation.teams.map((t) => ({ teamId: t.teamId, name: t.name, label: teamLabel({ id: t.teamId, name: t.name }) }))}
                    className={cn("text-callout font-semibold", VERDICT_TEXT[preview.evaluation.verdictTone])}
                  />
                ) : (
                  <div className="truncate text-callout font-semibold text-ink">{loading ? "Evaluating…" : "—"}</div>
                )}
                {/* while trading is closed the status takes the asset count's place (the step tabs count each side);
                    each fact keeps its words together and the line wraps between them (a 360px bar beside Review),
                    so "Trading Closed" and the fairness figure are never cut */}
                <div className="text-footnote text-muted">
                  <span className="whitespace-nowrap">
                    {closed ? (
                      <span className="font-bold text-warn">Trading Closed</span>
                    ) : (
                      <>
                        {assetList.length} asset{assetList.length === 1 ? "" : "s"}
                      </>
                    )}
                    {" ·"}
                  </span>{" "}
                  <span className="whitespace-nowrap">
                    {errors.length ? (
                      <span className="font-bold text-loss">
                        {errors.length} issue{errors.length === 1 ? "" : "s"}
                      </span>
                    ) : preview ? (
                      `Fairness ${Math.round(preview.evaluation.fairness * 100)}%`
                    ) : (
                      "…"
                    )}
                  </span>
                </div>
              </div>
              <button type="button" onClick={clearAll} aria-label="Clear" title="Clear" className={buttonClass("ghost", "md", "w-11 shrink-0 px-0 text-muted sm:w-10")}>
                <Trash2 size={16} aria-hidden />
              </button>
              {seg !== "review" ? (
                <button type="button" onClick={goReview} className={buttonClass("primary", "md")}>
                  Review
                </button>
              ) : (
                <button type="button" disabled={!canSubmit || pending} onClick={submit} className={buttonClass("primary", "md")} title={closed ? (rules.windowReason ?? "Trading Closed") : undefined}>
                  {pending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const VERDICT_TEXT = { fair: "text-win", slight: "text-warn", lopsided: "text-loss" } as const;
