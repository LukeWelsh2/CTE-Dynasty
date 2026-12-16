// Players search results (server component; Research › Stats), under one ruled "Players" bar.
// Phones, with `rowData` (playerRowsFor): the S4-A player rows (add / owner lead · photo · name, badge, team, injury,
// owner word · game line · FPTS and the sorted stat) whose stat block opens every other column
// (src/components/research/stats-list.tsx); the bar's value is the sort ("SORT FPTS ↓", a picker sheet: I-161).
// md+: the sortable table on the page (I-094: no card, no inner scroller; the header row follows the page while the
// table scrolls past, the player column sticks sideways). The whole player cell opens the player page (the photo the
// quick card); Add / Claim sit in the Owner column in place of the free-agent word, your own players carry a "…" menu
// (Drop) and other teams' a trade shortcut (I-168: no Action column).
import Link from "next/link";
import { ArrowDown, ArrowLeftRight, ArrowUp } from "lucide-react";
import { InjuryTag, PlayerHeadshot } from "@/components/ui/core";
import { PosPill, SectionBar } from "@/components/ui/fantasy";
import { OwnPlayerMenu, PlayerActionButton, WatchStar } from "@/components/players/player-actions";
import { PlayerCardButton } from "@/components/players/player-card";
import { GameCell, NewsDot, OwnerTag, type OwnerTagTeam } from "@/components/players/tags";
import { playersHref, sortHref, type PlayerFilters } from "@/lib/players/filters";
import { fmtKickoff } from "@/lib/players/format";
import { defaultSortDir, fmtStat, isProjectionTimeframe } from "@/lib/players/logic";
import type { PlayerRow } from "@/lib/players/search";
import { StatsList, StickyHeadScroller, type StatsListItem } from "@/components/research/stats-list";
import { StatsSortButton, type StatsSortOption } from "@/components/research/stats-filters";
import type { OwnerWord, PlayerRowData } from "@/lib/players/logic";
import { teamLabel } from "@/lib/manager-label";
import { YouTag } from "@/components/ui/fantasy";
import { ByWidth } from "@/components/ui/by-width";
import { STAT_BY_KEY } from "@/lib/settings/stat-catalog";
import { cn, fmtPts } from "@/lib/utils";

/** A header cell that follows the page (StickyHeadScroller's --thead-y) over the rows, with its rule. */
const HEAD_FOLLOW = "relative z-10 [transform:translateY(var(--thead-y,0px))] shadow-[inset_0_-1px_0_rgb(var(--c-rule))]";

function SortTh({ f, k, children, title, className, num = true }: { f: PlayerFilters; k: string; children: React.ReactNode; title?: string; className?: string; num?: boolean }) {
  const active = f.sort === k;
  return (
    <th className={cn(num && "num", HEAD_FOLLOW, className)} aria-sort={active ? (f.dir === "asc" ? "ascending" : "descending") : "none"} title={title}>
      <Link href={sortHref(f, k)} scroll={false} className={cn("-my-1 inline-flex min-h-7 items-center gap-0.5 hover:text-ink", active && "text-accent")}>
        {children}
        {active && (f.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </Link>
    </th>
  );
}

type TableProps = {
  rows: PlayerRow[];
  columns: string[];
  f: PlayerFilters;
  fptsLabel: string;
  tz: string;
  hasTeam: boolean;
  /** S4-A row data by player id (playerRowsFor): phones get the player rows with the row expander */
  rowData: Record<string, PlayerRowData>;
};

export function PlayersTable(props: TableProps) {
  const { sorts, current, dirHrefs } = sortOptions(props);
  return (
    <>
      {/* the count stays in the page's meta line; the bar's value is the sort at every width (md+ also sorts from the header) */}
      <SectionBar title="Players" value={<StatsSortButton options={sorts} current={current} dir={props.f.dir} dirHrefs={dirHrefs} />} />
      {/* both layouts are server-rendered; the one hidden at this width unmounts after hydration */}
      <ByWidth
        phone={<StatsPhoneList {...props} />}
        wide={
          <div className="hidden md:block">
            <PlayersGrid {...props} />
          </div>
        }
      />
    </>
  );
}

/**
 * The Owner column with the row's action (I-168): a free agent's Add / Claim / Locked takes the place of the "FA" word
 * (a player on waivers keeps his "W (Wed)" tag beside it); your player is your team's tag with a "…" menu (Drop
 * Player…); another team's player is its tag with a trade shortcut. Without a team (or an action), the plain tag.
 */
export function OwnerActionCell({
  owner,
  waiver,
  action,
  playerId,
  playerName,
  blockedReason,
  pendingClaim,
}: {
  owner: OwnerTagTeam | null;
  waiver?: Parameters<typeof OwnerTag>[0]["waiver"];
  action: PlayerRow["action"] | null | undefined;
  playerId: string;
  playerName: string;
  blockedReason?: string | null;
  pendingClaim?: { id: string; bid: number } | null;
}) {
  if (!owner) {
    if (action === "add" || action === "claim" || action === "blocked")
      return (
        <span className="inline-flex items-center gap-1.5">
          <PlayerActionButton playerId={playerId} playerName={playerName} action={action} blockedReason={blockedReason} pendingClaim={pendingClaim} />
          {waiver && <OwnerTag owner={null} waiver={waiver} />}
        </span>
      );
    return <OwnerTag owner={null} waiver={waiver} />;
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <OwnerTag owner={owner} />
      {action === "drop" && <OwnPlayerMenu playerId={playerId} playerName={playerName} />}
      {action === "trade" && (
        <Link
          href={`/trades/new?team=${owner.teamId}&player=${playerId}`}
          aria-label={`Propose a trade for ${playerName}`}
          title="Propose a trade"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted transition-colors duration-press hover:bg-sunken hover:text-ink active:bg-pressed"
        >
          <ArrowLeftRight size={14} aria-hidden />
        </Link>
      )}
    </span>
  );
}

/**
 * OwnerActionCell for a list built from S4-A owner words (PlayerRowData.owner: ADP, Depth Charts): your team is the
 * YOU tag (+ its "…" menu: Drop), another team its code in the label face (+ the trade shortcut), a claim its words
 * ("Waivers · Clears Sat"), a free agent the Add / Claim button or "FA".
 */
export function OwnerWordCell({
  word,
  action,
  playerId,
  playerName,
  blockedReason,
  pendingClaim,
}: {
  word: OwnerWord;
  action: PlayerRowData["action"] | null | undefined;
  playerId: string;
  playerName: string;
  blockedReason?: string | null;
  pendingClaim?: { id: string; bid: number } | null;
}) {
  const owned = word.kind === "team" || word.kind === "mine";
  const label = owned ? (
    word.you ? (
      <YouTag className="ml-0" />
    ) : (
      <span className="t-label text-ink" title={teamLabel(word.text, word.manager)}>
        {word.short}
      </span>
    )
  ) : action === "add" || action === "claim" || action === "blocked" ? null : (
    <span className="t-label text-muted" title={word.text}>
      {word.kind === "fa" ? "FA" : word.text}
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1.5">
      {label}
      {!owned && (action === "add" || action === "claim" || action === "blocked") && (
        <PlayerActionButton playerId={playerId} playerName={playerName} action={action} blockedReason={blockedReason} pendingClaim={pendingClaim} />
      )}
      {owned && action === "drop" && <OwnPlayerMenu playerId={playerId} playerName={playerName} />}
      {owned && action === "trade" && word.teamId && (
        <Link
          href={`/trades/new?team=${word.teamId}&player=${playerId}`}
          aria-label={`Propose a trade for ${playerName}`}
          title="Propose a trade"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted transition-colors duration-press hover:bg-sunken hover:text-ink active:bg-pressed"
        >
          <ArrowLeftRight size={14} aria-hidden />
        </Link>
      )}
    </span>
  );
}

function PlayersGrid({ rows, columns, f, fptsLabel, tz, hasTeam }: TableProps) {
  const proj = isProjectionTimeframe(f.tf);
  return (
    <StickyHeadScroller className="mt-2">
      <table className="tbl text-footnote">
        <thead>
          <tr>
            <SortTh f={f} k="name" num={false} className="tbl-sticky !z-20 min-w-[260px] shadow-[inset_-1px_0_0_rgb(var(--c-line)),inset_0_-1px_0_rgb(var(--c-rule))]">
              Player
            </SortTh>
            <SortTh f={f} k="owner" num={false} title={hasTeam ? "Fantasy owner · add, claim, drop or trade" : "Fantasy owner"}>
              Owner
            </SortTh>
            <SortTh f={f} k="salary" title="Salary · contract years remaining">
              Contract
            </SortTh>
            <SortTh f={f} k="age">Age</SortTh>
            <SortTh f={f} k="bye">Bye</SortTh>
            <SortTh f={f} k="opp" num={false} title="This week's opponent (sort by kickoff)">
              Opp
            </SortTh>
            <SortTh f={f} k="pts" title={`Fantasy points — ${fptsLabel}`}>
              FPTS
            </SortTh>
            <SortTh f={f} k="avg" title="Average fantasy points per game played">
              Avg
            </SortTh>
            <SortTh f={f} k="proj" title="This week's projected fantasy points">
              Proj
            </SortTh>
            {columns.map((c) => (
              <SortTh key={c} f={f} k={`stat:${c}`} title={STAT_BY_KEY[c]?.label ?? c}>
                {statHeader(c)}
              </SortTh>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const mine = r.owner?.isMine;
            return (
              <tr key={r.player.id} className={cn(mine && "row-mine")}>
                <td className="tbl-sticky">
                  <div className="flex items-center gap-1.5">
                    <span className="t-figure w-6 shrink-0 text-right text-figure-sm text-muted">{r.rank}</span>
                    <WatchStar playerId={r.player.id} watched={r.watched} playerName={r.player.fullName} className="relative z-[1] -mx-0.5" />
                    <PlayerCardButton playerId={r.player.id} playerName={r.player.fullName} className="relative z-[1]">
                      <PlayerHeadshot player={r.player} size={30} />
                    </PlayerCardButton>
                    {/* the whole cell (name and sub-line) opens the player page; the star, photo and news stay their own */}
                    <Link href={`/players/${r.player.id}`} prefetch={false} title={r.player.fullName} className="group/name min-w-0 after:absolute after:inset-0 after:content-['']">
                      <span className="flex items-center gap-1">
                        <span className={cn("truncate font-semibold group-hover/name:underline", mine ? "text-accent" : "text-ink")}>{r.player.fullName}</span>
                        <InjuryTag status={r.injury.status} />
                      </span>
                      <span className="flex items-center gap-1 text-footnote leading-tight text-muted">
                        <PosPill pos={r.player.position} className="h-4 min-w-[24px] text-badge" /> {r.player.team ?? "FA"}
                        {r.player.yearsExp === 0 && <span className="font-semibold text-accent">R</span>}
                      </span>
                    </Link>
                    <NewsDot playerId={r.player.id} news={r.news} tz={tz} className="relative z-[1]" />
                  </div>
                </td>
                <td className="whitespace-nowrap">
                  {hasTeam ? (
                    <OwnerActionCell
                      owner={r.owner}
                      waiver={r.waiver}
                      action={r.action}
                      playerId={r.player.id}
                      playerName={r.player.fullName}
                      blockedReason={r.blockedReason}
                      pendingClaim={r.pendingClaim}
                    />
                  ) : (
                    <OwnerTag owner={r.owner} waiver={r.waiver} />
                  )}
                </td>
                <td className="num whitespace-nowrap">
                  {r.contract ? (
                    <span title={`$${r.contract.salary} for ${r.contract.years} more season(s)`}>
                      <b className="font-semibold">${r.contract.salary}</b>
                      <span className="text-muted"> · {r.contract.years}y</span>
                      {r.contract.status !== "ACTIVE" && <span className="ml-1 font-voice text-label uppercase text-muted">{r.contract.status}</span>}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className="num">{r.player.age ?? "—"}</td>
                <td className="num">{r.bye ?? "—"}</td>
                <td>
                  <GameCell game={r.game} bye={!!r.player.team && !r.game} kickoffLabel={r.game ? fmtKickoff(r.game.startTime, tz) : null} />
                </td>
                <td className="num font-semibold text-ink">{r.pts === null ? "—" : fmtPts(r.pts, 1)}</td>
                <td className="num">{fmtPts(r.avg, 1)}</td>
                <td className="num">{fmtPts(r.proj, 1)}</td>
                {columns.map((c) => (
                  <td key={c} className="num text-muted">
                    {r.stats[c] === null ? "—" : proj || f.tf === "avg" ? fmtProj(r.stats[c]) : fmtStat(r.stats[c])}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </StickyHeadScroller>
  );
}

/** The phone sort picker's options (every column the md+ table sorts by), the bar's short forms and their hrefs. */
function sortOptions({ columns, f, fptsLabel }: Pick<TableProps, "columns" | "f" | "fptsLabel">) {
  const base: { value: string; label: string; short: string }[] = [
    { value: "pts", label: `FPTS (${fptsLabel})`, short: "FPTS" },
    { value: "avg", label: "Avg per game", short: "Avg" },
    { value: "proj", label: "This week's projection", short: "Proj" },
    { value: "name", label: "Name", short: "Name" },
    { value: "owner", label: "Fantasy owner", short: "Owner" },
    { value: "salary", label: "Contract salary", short: "Salary" },
    { value: "age", label: "Age", short: "Age" },
    { value: "bye", label: "Bye week", short: "Bye" },
    { value: "opp", label: "Kickoff", short: "Kickoff" },
    ...columns.map((c) => ({ value: `stat:${c}`, label: STAT_BY_KEY[c]?.label ?? statHeader(c), short: statHeader(c) })),
  ];
  if (!base.some((o) => o.value === f.sort)) {
    const label = f.sort.startsWith("stat:") ? (STAT_BY_KEY[f.sort.slice(5)]?.label ?? f.sort) : f.sort === "rank" ? "Rank" : f.sort;
    base.push({ value: f.sort, label, short: f.sort.startsWith("stat:") ? statHeader(f.sort.slice(5)) : label });
  }
  const sorts: StatsSortOption[] = base.map((o) => ({ ...o, href: playersHref(f, { sort: o.value, dir: o.value === f.sort ? f.dir : defaultSortDir(o.value) }) }));
  return { sorts, current: f.sort, dirHrefs: { asc: playersHref(f, { dir: "asc" }), desc: playersHref(f, { dir: "desc" }) } };
}

/** The second number on a phone row: the sorted stat when sorting by one, else this week's projection. */
function secondStat(r: PlayerRow, f: PlayerFilters): { label: string; value: string } {
  const proj = isProjectionTimeframe(f.tf);
  if (f.sort.startsWith("stat:")) {
    const k = f.sort.slice(5);
    const v = r.stats[k];
    return { label: statHeader(k), value: v === null || v === undefined ? "—" : proj || f.tf === "avg" ? fmtProj(v) : fmtStat(v) };
  }
  if (f.sort === "avg") return { label: "Avg", value: fmtPts(r.avg, 1) };
  if (f.sort === "age") return { label: "Age", value: r.player.age === null ? "—" : String(r.player.age) };
  if (f.sort === "bye") return { label: "Bye", value: r.bye === null ? "—" : String(r.bye) };
  if (f.sort === "salary") return { label: "Sal", value: r.contract ? `$${r.contract.salary}` : "—" };
  return { label: "Proj", value: fmtPts(r.proj, 1) };
}

/** Phones (Research › Stats): the S4-A rows; the stat block opens every column the row doesn't show. */
function StatsPhoneList({ rows, columns, f, fptsLabel, hasTeam, rowData }: TableProps) {
  const proj = isProjectionTimeframe(f.tf);
  const items: StatsListItem[] = [];
  for (const r of rows) {
    const row = rowData[r.player.id];
    if (!row) continue;
    const x = secondStat(r, f);
    const fpts = r.pts === null ? "—" : fmtPts(r.pts, 1);
    items.push({
      row,
      watched: r.watched,
      cols: [
        { label: "FPTS", value: fpts, title: `Fantasy points: ${fptsLabel}` },
        { label: x.label, value: x.value },
      ],
      detail: [
        { label: "FPTS", value: fpts, title: `Fantasy points: ${fptsLabel}` },
        { label: "Avg", value: fmtPts(r.avg, 1), title: "Average fantasy points per game played" },
        { label: "Proj", value: fmtPts(r.proj, 1), title: "This week's projected fantasy points" },
        { label: "Age", value: r.player.age == null ? "—" : String(r.player.age) },
        { label: "Bye", value: r.bye == null ? "—" : String(r.bye) },
        {
          label: "Contract",
          value: r.contract ? `$${r.contract.salary} · ${r.contract.years}y${r.contract.status !== "ACTIVE" ? ` ${r.contract.status}` : ""}` : "—",
          title: r.contract ? `$${r.contract.salary} for ${r.contract.years} more season(s)` : "No contract",
        },
        ...columns.map((c) => ({
          label: statHeader(c),
          title: STAT_BY_KEY[c]?.label ?? c,
          value: r.stats[c] === null || r.stats[c] === undefined ? "—" : proj || f.tf === "avg" ? fmtProj(r.stats[c]) : fmtStat(r.stats[c]),
        })),
      ],
    });
  }
  return (
    <div className="md:hidden">
      <StatsList items={items} hasTeam={hasTeam} />
    </div>
  );
}

function fmtProj(v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  return v === 0 ? "0" : v.toFixed(1);
}

const GROUP_PREFIX: Record<string, string> = { Passing: "Pa", Rushing: "Ru", Receiving: "Re" };
function statHeader(key: string): string {
  const d = STAT_BY_KEY[key];
  if (!d) return key;
  const pre = GROUP_PREFIX[d.group];
  if (pre && !["Tgt", "Rec"].includes(d.short)) return `${pre}${d.short}`;
  return d.short;
}
