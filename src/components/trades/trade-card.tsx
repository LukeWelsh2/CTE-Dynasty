// Trade card (v4): one bordered card per trade. Header = status pill · "Nov 12 · Week 9" · Details (the link to
// /trades/[id]); each side = a team head (disc, name, YOU, "SALARY IN: $27") over what that team received: player rows
// (the shared PlayerRow, tap = player card; line 3 says where he is now), pick rows ("2027 2nd Round Pick" /
// "Originally X's pick"), waiver budget rows ("Waiver Budget" / AMOUNT). A reversed trade ends with the
// commissioner's reason in a grey inset. Open offers add the fairness meter, cap lines, drops, the message, the
// timer and the action pills in a footer.
//
// Also exported for other trade pages: StatusBadge (the v4 status pill), PickIcon / FabIcon (round asset glyphs),
// AssetLine (the builder preview's asset row), TradeTimeline (the trade page's step line) and the sub-line helpers that
// name a team the §4.4 way ("Now with Avery - Gridiron Gang"): TeamPhrase, subLine, pickOriginPhrase.
import Link from "next/link";
import { Badge, TeamLogo, TeamName, YouTag, statusTone } from "@/components/ui/core";
import { BarTotal } from "@/components/ui/viz";
import { HeadshotBadge, InjuryLetter, PosPill, RosterStat } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { PlayerRow } from "@/components/players/player-row";
import { tradeStatusWord } from "@/components/trades/trade-row";
import { cn, fmtPts } from "@/lib/utils";
import { shortName } from "@/lib/team/format";
import type { TradeView, TradeAssetView } from "@/lib/trades/views";
import { contractText, fmtWhen, money, pickOrigin, pickTitle, possessive, timeLeft } from "@/lib/trades/format";
import { teamLabel } from "@/lib/manager-label";
import { CapLine, FairnessMeter, ValueBar } from "@/components/trades/value-display";

/** "Nov 12" in the league timezone (the full time is on the trade page). */
export function shortDay(d: Date, tz: string) {
  return new Date(d).toLocaleDateString("en-US", { timeZone: tz, month: "short", day: "numeric" });
}

/** The date a trade card shows: when it went through (a reversed trade keeps its trade date), was vetoed, or was proposed. */
export function tradeCardDate(t: Pick<TradeView, "status" | "createdAt" | "updatedAt" | "completedAt">): Date {
  if (t.status === "COMPLETED" || t.status === "REVERSED") return t.completedAt ?? t.updatedAt;
  if (t.status === "PROPOSED" || t.status === "ACCEPTED") return t.createdAt;
  return t.updatedAt;
}

/** The v4 status pill (grey capsule, tone dot, caps word): Completed / Pending / In Review / Reversed … */
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="status" tone={statusTone(status)}>
      {tradeStatusWord(status)}
    </Badge>
  );
}

/** Round glyph for a draft pick ("R2"): a grey disc the size of a headshot so rows line up. PickIcon and FabIcon stay
 *  voice asset glyphs (the label face, scaled with the disc): they are assets, not team crests (Press Box C6). */
export function PickIcon({ round, size = 40 }: { round: number | string | null | undefined; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-sunken font-voice font-bold leading-none text-muted"
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.28)) }}
      aria-hidden
    >
      R{round ?? "?"}
    </span>
  );
}

/** Round glyph for waiver budget dollars ("$"). */
export function FabIcon({ size = 40 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-sunken font-voice font-bold leading-none text-muted"
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.3)) }}
      aria-hidden
    >
      $
    </span>
  );
}

// ───────────────────────────── team names in sub-lines (docs/DESIGN.md §4.4) ─────────────────────────────

/** A team as a sub-line names it: with `id` the kit's TeamName puts the manager's first name in front; no id = the name alone. */
export type TeamRef = { id?: string | null; name: string };

/**
 * "Now with " + a team name (+ "’s pick") on one line: the words and the manager's first name keep their width, only
 * the team name ends in "…".
 */
export function TeamPhrase({ before, team, after, className }: { before?: string; team: TeamRef; after?: string; className?: string }) {
  return (
    <span className={cn("flex min-w-0 max-w-full items-baseline", className)}>
      {before && <span className="shrink-0 whitespace-pre">{before} </span>}
      {/* a 12px regular sub-line: the team name steps up to 500 so its regular first name reads lighter (§4.4) */}
      <TeamName team={team} className="font-medium" />
      {after && <span className="shrink-0 whitespace-pre">{after}</span>}
    </span>
  );
}

/**
 * One 16px sub-line of " · "-joined parts (text or a TeamPhrase); null when every part is empty. The first part shrinks
 * (text ends in "…", a team phrase cuts only its team name); a later part shows only when it fits whole (otherwise it
 * drops onto a hidden second line), so a manager's first name is never cut.
 */
export function subLine(parts: React.ReactNode[], opts: { className?: string; title?: string } = {}): React.ReactNode {
  const shown = parts.filter((p) => p != null && p !== false && p !== "");
  if (!shown.length) return null;
  return (
    <span className={cn("flex h-4 min-w-0 flex-wrap items-baseline overflow-hidden", opts.className)} title={opts.title}>
      {shown.map((p, i) =>
        i === 0 ? (
          <span key={i} className="flex min-w-0 max-w-full items-baseline">
            {typeof p === "string" ? <span className="min-w-0 truncate">{p}</span> : p}
          </span>
        ) : (
          <span key={i} className="flex shrink-0 items-baseline whitespace-pre">
            {" · "}
            {p}
          </span>
        ),
      )}
    </span>
  );
}

/** "Originally Avery - Gridiron Gang’s pick": pickOrigin (@/lib/trades/format) with the team name in the §4.4 form. */
export function pickOriginPhrase(pick: { originalTeamId: string; originalTeamName: string | null }, fromTeamId: string, fromTeamName?: string | null): React.ReactNode {
  const name = (pick.originalTeamId === fromTeamId ? (fromTeamName ?? pick.originalTeamName) : pick.originalTeamName)?.trim();
  if (!name) return pickOrigin(pick, fromTeamId, fromTeamName);
  return <TeamPhrase before="Originally" team={{ id: pick.originalTeamId, name }} after={`${possessive(name).slice(name.length)} pick`} />;
}

/** The builder preview's compact asset row (value bar at the right). */
export function AssetLine({
  asset,
  maxValue,
  showValue = true,
  from,
  dense,
  extra,
}: {
  asset: Pick<TradeAssetView, "type" | "label" | "player" | "salary" | "contractYears" | "seasonPoints" | "ppg" | "pick" | "faabAmount" | "value" | "components" | "isRookieContract" | "retainPercent">;
  maxValue: number;
  showValue?: boolean;
  /** the sending team (3+ team trades): "from Avery - Gridiron Gang" */
  from?: TeamRef | null;
  dense?: boolean;
  extra?: React.ReactNode;
}) {
  const size = dense ? 36 : 40;
  let icon: React.ReactNode;
  let title: React.ReactNode;
  let meta: React.ReactNode;
  let note: React.ReactNode = null;
  if (asset.type === "PLAYER" && asset.player) {
    const p = asset.player;
    icon = <HeadshotBadge player={{ id: p.id, fullName: p.fullName, position: p.position }} nflTeam={p.team} size={size} />;
    title = (
      <span className="flex min-w-0 items-center gap-1.5">
        <Link href={`/players/${p.id}`} title={p.fullName} className="truncate text-headline text-ink hover:underline">
          {p.fullName}
        </Link>
        <InjuryLetter status={p.injuryStatus} className="text-footnote" />
      </span>
    );
    meta = (
      <>
        <PosPill pos={p.position} />
        <span className="min-w-0 truncate">
          {p.position === "DEF" ? "" : (p.team ?? "FA")}
          {p.age ? ` · ${p.age}y` : ""}
          <span className="numeral font-medium text-ink"> · {contractText(asset.salary, asset.contractYears)}</span>
        </span>
        {asset.isRookieContract && <Badge tone="green">Rookie</Badge>}
      </>
    );
    const bits = [
      asset.seasonPoints !== undefined && !dense ? `${fmtPts(asset.seasonPoints, 1)} pts${asset.ppg ? ` · ${asset.ppg} ppg` : ""}` : null,
      asset.retainPercent ? `${asset.retainPercent}% retained ($${Math.round(((asset.salary ?? 0) * asset.retainPercent) / 100)})` : null,
    ].filter(Boolean);
    // who sends it comes first (a 3+ team trade): the stats follow when they fit
    note = subLine([from ? <TeamPhrase before="from" team={from} /> : null, bits.join(" · ")], {
      className: "mt-0.5 text-footnote text-muted",
      title: asset.retainPercent ? "Share of the salary the sending team keeps paying as dead money" : undefined,
    });
  } else if (asset.type === "PICK") {
    icon = <PickIcon round={asset.pick?.round} size={size} />;
    title = (
      <span className="line-clamp-2 text-headline text-ink" title={asset.label}>
        {asset.pick ? pickTitle(asset.pick) : asset.label}
      </span>
    );
    meta = asset.pick?.usedBy ? (
      <span className="min-w-0 truncate">
        Used{asset.pick.pickInRound ? ` at ${asset.pick.round}.${String(asset.pick.pickInRound).padStart(2, "0")}` : ""}:{" "}
        <Link href={`/players/${asset.pick.usedBy.id}`} className="font-semibold text-accent hover:underline">
          {asset.pick.usedBy.fullName}
        </Link>{" "}
        ({asset.pick.usedBy.position})
      </span>
    ) : (
      <span className="min-w-0 truncate">{asset.pick ? (asset.pick.pickInRound ? `Pick ${asset.pick.slotLabel}` : `Projected ${asset.pick.slotLabel}`) : "Rookie draft pick"}</span>
    );
    if (from) note = <TeamPhrase before="from" team={from} className="mt-0.5 text-footnote text-muted" />;
  } else {
    icon = <FabIcon size={size} />;
    title = <span className="t-figure text-figure text-ink">${asset.faabAmount ?? 0}</span>;
    meta = <span>Waiver Budget</span>;
    if (from) note = <TeamPhrase before="from" team={from} className="mt-0.5 text-footnote text-muted" />;
  }
  return (
    <div className={cn("flex gap-3", extra ? "items-start" : "items-center", dense ? "min-h-[52px] py-2" : "min-h-[60px] py-2.5")}>
      {icon}
      <div className="min-w-0 flex-1">
        {title}
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-footnote text-muted">{meta}</div>
        {note}
        {extra}
      </div>
      {showValue && <ValueBar value={asset.value} max={maxValue} components={asset.components} label={asset.label} className={cn("shrink-0", extra && "pt-0.5")} />}
    </div>
  );
}

export function TradeTimeline({ trade, tz }: { trade: TradeView; tz: string }) {
  const steps: { label: string; at: Date | null; state: "done" | "current" | "todo" | "bad" }[] = [{ label: "Proposed", at: trade.createdAt, state: "done" }];
  const allAccepted = trade.teams.every((t) => t.accepted);
  const s = trade.status;
  const bad = s === "REJECTED" || s === "CANCELLED" || s === "VETOED" || s === "EXPIRED" || s === "COUNTERED";
  if (s === "PROPOSED") steps.push({ label: allAccepted ? "Accepted" : `Waiting on ${trade.teams.filter((t) => !t.accepted).map((t) => t.abbrev).join(", ")}`, at: null, state: "current" });
  else if (bad && !trade.acceptedAt) steps.push({ label: tradeStatusWord(s), at: trade.updatedAt, state: "bad" });
  else steps.push({ label: "Accepted", at: trade.acceptedAt ?? trade.completedAt, state: "done" });
  if (s === "ACCEPTED") steps.push({ label: trade.reviewEndsAt ? `League vote · ${timeLeft(trade.reviewEndsAt) ?? ""}` : "Commissioner review", at: null, state: "current" });
  else if (trade.acceptedAt && (s === "VETOED" || s === "CANCELLED")) steps.push({ label: tradeStatusWord(s), at: trade.updatedAt, state: "bad" });
  if (s === "COMPLETED" || s === "REVERSED") steps.push({ label: "Completed", at: trade.completedAt, state: "done" });
  if (s === "REVERSED") steps.push({ label: "Reversed", at: trade.updatedAt, state: "bad" });
  if (!bad && s !== "COMPLETED" && s !== "REVERSED") steps.push({ label: "Processed", at: null, state: "todo" });
  return (
    <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-footnote">
      {steps.map((st, i) => (
        <li key={i} className="flex items-center gap-1.5">
          {i > 0 && <span className="h-px w-3 bg-line" aria-hidden />}
          <span
            aria-hidden
            className={cn(
              "inline-block h-2 w-2 rounded-full",
              st.state === "done" && "bg-win",
              st.state === "current" && "animate-pulseDot3 bg-warn",
              st.state === "todo" && "bg-track",
              st.state === "bad" && "bg-loss",
            )}
          />
          <span className={cn("font-semibold", st.state === "todo" ? "text-muted" : "text-ink")}>{st.label}</span>
          {st.at && <span className="text-muted">{fmtWhen(st.at, tz)}</span>}
        </li>
      ))}
    </ol>
  );
}

// ───────────────────────────── v4 asset rows ─────────────────────────────

/** Salary the team takes on in this trade (the players it receives, at their trade-time salary). */
export function salaryIn(trade: Pick<TradeView, "assets">, teamId: string): number {
  return trade.assets.filter((a) => a.type === "PLAYER" && a.toTeamId === teamId).reduce((s, a) => s + (a.salary ?? 0), 0);
}

/** Line 3 of a traded player's row: where he is today, from the receiving team's point of view ("Now with <team>"). */
export function whereNow(trade: Pick<TradeView, "status">, a: Pick<TradeAssetView, "holder" | "fromTeamId" | "toTeamId">, viewerTeamId?: string | null): React.ReactNode {
  if (a.holder === undefined || trade.status === "PROPOSED" || trade.status === "ACCEPTED") return null;
  if (a.holder === null) return "Not on a roster now";
  const h = a.holder;
  const withWho = (words: string) => (h.teamId === viewerTeamId ? `${words} your team` : <TeamPhrase before={words} team={{ id: h.teamId, name: h.name }} />);
  if (trade.status === "REVERSED") return withWho(h.teamId === a.fromTeamId ? "Back with" : "Now with");
  if (trade.status !== "COMPLETED") return null;
  return h.teamId === a.toTeamId ? null : withWho("Now with");
}

/** A shell with the player row's geometry (64px, inset hairline, none under the last row). */
export function TradeAssetShell({ lead, title, sub, col, className }: { lead: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; col?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("group/prow relative", className)}>
      <div className="flex min-h-16 items-center gap-2 border-b border-line py-1.5 group-last/prow:border-b-0">
        <span className="flex w-[56px] shrink-0 justify-center">{lead}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-headline text-ink">{title}</div>
          {sub != null && sub !== false && <div className="mt-0.5 truncate text-footnote text-muted">{sub}</div>}
        </div>
        {col}
      </div>
    </div>
  );
}

/** One received asset in the v4 card / trade page: player row, pick row or waiver budget row. */
export function TradeAssetRow({
  trade,
  asset: a,
  viewerTeamId,
  teamOf,
  multi,
  extra,
}: {
  trade: Pick<TradeView, "status">;
  asset: TradeAssetView;
  viewerTeamId?: string | null;
  /** a trade team by id, for "From <team>" / "Originally <team>’s pick" */
  teamOf: (id: string) => TeamRef;
  /** 3+ teams: say who sent it */
  multi?: boolean;
  /** replaces the default line 3 (the trade page's "points since") */
  extra?: React.ReactNode;
}) {
  const from = multi ? <TeamPhrase before="From" team={teamOf(a.fromTeamId)} /> : null;
  if (a.type === "PLAYER" && a.player) {
    const p = a.player;
    const open = trade.status === "PROPOSED" || trade.status === "ACCEPTED";
    const now = whereNow(trade, a, viewerTeamId);
    const offerLine = open
      ? [a.retainPercent ? `${a.retainPercent}% salary retained` : null, a.seasonPoints !== undefined ? `${fmtPts(a.seasonPoints, 1)} pts this season` : null].filter(Boolean).join(" · ")
      : null;
    const line = extra ?? subLine([from, now ?? offerLine], { className: "text-muted" });
    return (
      <PlayerRow
        player={{ id: p.id, name: p.fullName, short: shortName(p.fullName, p.position), position: p.position, nflTeam: p.team, injury: p.injuryStatus, espnId: a.espnId ?? null }}
        line3={line == null || line === false || line === "" ? undefined : typeof line === "string" ? <span className="truncate text-muted">{line}</span> : line}
        cols={[
          { label: "Salary", value: money(a.salary) },
          { label: "Yrs", value: a.contractYears ?? "–" },
        ]}
      />
    );
  }
  if (a.type === "PICK") {
    const pk = a.pick;
    const used = pk?.usedBy ? `Used at ${pk.slotLabel}: ${shortName(pk.usedBy.fullName, pk.usedBy.position)}` : null;
    return (
      <TradeAssetShell
        lead={<PickIcon round={pk?.round} size={48} />}
        title={pk ? pickTitle(pk) : a.label}
        sub={extra ?? subLine([from, pk ? pickOriginPhrase(pk, a.fromTeamId, teamOf(a.fromTeamId).name) : null, used])}
      />
    );
  }
  return (
    <TradeAssetShell
      lead={<FabIcon size={48} />}
      title="Waiver Budget"
      sub={extra ?? <TeamPhrase before="From" team={teamOf(a.fromTeamId)} />}
      col={<RosterStat label="Amount" value={money(a.faabAmount ?? 0)} />}
    />
  );
}

/** "Reversed by the commissioner: “reason.”" — the grey inset at the end of a reversed trade. */
export function ReversalInset({ note, className }: { note: string | null; className?: string }) {
  return (
    <p className={cn("rounded-tile bg-sunken px-3 py-2.5 text-callout text-ink [text-wrap:pretty]", className)}>
      <b className="font-semibold">Reversed by the commissioner{note ? ":" : "."}</b>
      {note ? ` “${note}”` : ""}
    </p>
  );
}

export function TradeCard({
  trade,
  tz,
  viewerTeamId,
  actions,
  results,
  showValues = true,
  className,
}: {
  trade: TradeView;
  tz: string;
  viewerTeamId?: string | null;
  actions?: React.ReactNode;
  /** extra content under each team's assets (history "results so far"), keyed by team id */
  results?: Record<string, React.ReactNode>;
  /** the fairness meter (and cap lines) of an offer; a settled league trade keeps its values on the trade page */
  showValues?: boolean;
  className?: string;
}) {
  const ev = trade.evaluation;
  const teamOf = (id: string): TeamRef => {
    const t = trade.teams.find((x) => x.teamId === id);
    return t ? { id: t.teamId, name: t.name } : { name: "another team" };
  };
  const proposer = trade.teams.find((t) => t.teamId === trade.proposerTeamId);
  const multi = trade.teams.length > 2;
  const open = trade.status === "PROPOSED" || trade.status === "ACCEPTED";
  const left = trade.status === "PROPOSED" ? timeLeft(trade.expiresAt) : trade.status === "ACCEPTED" ? timeLeft(trade.reviewEndsAt) : null;
  const when = `${shortDay(tradeCardDate(trade), tz)} · Week ${trade.week}`;
  const note = trade.resolutionNote && !open && trade.status !== "REVERSED" ? trade.resolutionNote : null;
  const hasFooter = (showValues && ev && open) || trade.message || note || actions;
  return (
    <article className={cn("card overflow-hidden", className)}>
      <Link
        href={`/trades/${trade.id}`}
        data-trade-card=""
        aria-label={`Trade details: ${tradeStatusWord(trade.status)}, ${when}`}
        className="flex min-h-12 items-center gap-2 border-b border-line px-4 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
      >
        <StatusBadge status={trade.status} />
        {trade.parentTradeId && <Badge tone="amber">Counter</Badge>}
        <span className="min-w-0 flex-1 truncate text-callout text-ink">{when}</span>
        <span className="shrink-0 text-callout text-accent">Details</span>
      </Link>
      {open && (proposer || (left && left !== "ended")) && (
        <p className="flex flex-wrap items-center gap-x-1 px-4 pt-2 text-footnote">
          {left && left !== "ended" && (
            <span className="flex items-center gap-1 font-semibold text-warn">
              <Icon name="clock" size={13} /> {trade.status === "ACCEPTED" ? "Review ends" : "Expires"}: {left}
            </span>
          )}
          {proposer && (
            <span className="text-muted">
              {left && left !== "ended" ? "· " : ""}
              {proposer.teamId === viewerTeamId ? "You" : proposer.abbrev || proposer.name} proposed
            </span>
          )}
        </p>
      )}
      <div className={cn("grid md:divide-x md:divide-line", multi ? "md:grid-cols-3" : "md:grid-cols-2")}>
        {trade.teams.map((t, i) => {
          const incoming = trade.assets.filter((a) => a.toTeamId === t.teamId);
          const evT = ev?.teams.find((x) => x.teamId === t.teamId);
          const mine = t.teamId === viewerTeamId;
          // Salary In only sums something new with two or more players: one player's row already shows his Salary
          // (FF-06), and the name then gets the full width
          const playersIn = incoming.filter((a) => a.type === "PLAYER").length;
          return (
            <section key={t.teamId} aria-label={`${t.name} receives`} className={cn("min-w-0 px-4", i > 0 && "border-t border-line md:border-t-0")}>
              <div className="flex min-h-14 items-center gap-3 py-2">
                <span className="flex w-[56px] shrink-0 justify-center">
                  <TeamLogo team={t} size={32} />
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  {/* the full name on up to two lines, never cut to "Blindside Ban…" */}
                  <TeamName team={{ id: t.teamId, name: t.name }} manager={t.manager} wrap title={teamLabel(t.name, t.manager)} className="line-clamp-2 min-w-0 text-headline text-ink" />
                  {mine && <YouTag />}
                  {trade.status === "PROPOSED" && (
                    <span className={cn("shrink-0 t-label", t.accepted ? "text-win" : "text-muted")}>{t.accepted ? "Accepted" : "Waiting"}</span>
                  )}
                </span>
                {playersIn > 1 && <BarTotal label="Salary In" value={money(salaryIn(trade, t.teamId))} />}
              </div>
              {incoming.length ? (
                <div>
                  {incoming.map((a) => (
                    <TradeAssetRow key={a.id} trade={trade} asset={a} viewerTeamId={viewerTeamId} teamOf={teamOf} multi={multi} />
                  ))}
                </div>
              ) : (
                <p className="pb-3 text-footnote text-muted">Nothing: roster relief only.</p>
              )}
              {t.drops.length > 0 && (
                <p className="border-t border-line py-2 text-footnote text-muted">
                  Drops <span className="font-semibold text-ink">{t.drops.map((d) => `${d.fullName} (${d.position})`).join(", ")}</span>
                </p>
              )}
              {showValues && evT?.cap && open && (
                <div className="pb-2">
                  <CapLine before={evT.cap.before} after={evT.cap.after} cap={evT.cap.cap} />
                </div>
              )}
              {results?.[t.teamId]}
            </section>
          );
        })}
      </div>
      {trade.status === "REVERSED" && <ReversalInset note={trade.resolutionNote} className="mx-4 mb-4 mt-1" />}
      {hasFooter && (
        <footer className="space-y-3 border-t border-line px-4 py-3">
          {showValues && ev && open && (
            <FairnessMeter compact teams={ev.teams.map((t) => ({ teamId: t.teamId, name: t.name, label: teamLabel(t.name, trade.teams.find((x) => x.teamId === t.teamId)?.manager), received: t.received, net: t.net }))} fairness={ev.fairness} verdict={ev.verdict} tone={ev.verdictTone} />
          )}
          {trade.message && (
            <p className="flex items-start gap-2 text-footnote text-ink">
              <Icon name="chatBubble" size={14} className="mt-[2px] shrink-0 text-muted" />
              <span className="min-w-0 break-words">“{trade.message}”</span>
            </p>
          )}
          {note && <p className="text-footnote text-muted">{note}</p>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </footer>
      )}
    </article>
  );
}
