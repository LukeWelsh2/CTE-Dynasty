// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// PlayerRow (Stage 4 shared piece, S4-A). Server-safe: no hooks; renders from server pages and from client sheets.
//
// The one player row every Research / Moves list and the search sheet use: the roster row's geometry (64px; 36px lead ·
// 56×46 photo block · text · two number columns · action), tap anywhere for the player card.
//
// FROZEN PROPS (other Stage 4 packages build on these; add optional props only):
//
//   <PlayerRow
//     player={{ id, name, short?, position, nflTeam, injury?, espnId?, news? }}
//     owner?={OwnerWord | null}      line 2, after the NFL team and the injury letter: "· Team A" + YOU,
//                                    "· Waivers · Clears Sat", "· Locked", "· Free agent" (owner-word.tsx)
//     line3?={ReactNode}             line 3: usually <PlayerGameLine game oprkTone />; any node (a note, a stat line)
//     cols?={PlayerRowCol[]}         up to two right-aligned RosterStat columns: { label, value, tone?, title? }
//     lead?={ReactNode}              the 36px lead column: <AcquireLead/> (player-actions), <OwnerLead/>, <RankLead/>;
//                                    omitted = no lead column (the photo starts at the gutter)
//     action?={ReactNode}            a trailing control (a button, a ⋯); sits above the row's tap target
//     card?={boolean}                default true: tapping the row opens the player card (PlayerCardButton); false =
//                                    a plain row (the caller wraps it in its own link or button)
//     bleed?={boolean}               the row's press highlight runs edge to edge (-mx-4 px-4) while its hairline stays
//                                    on the 16px gutters; inside a sheet add className "sm:-mx-5 sm:px-5"
//     dim?, rowKey? (data-row), className?
//   />
//
//   <PlayerGameLine game={PlayerRowData["game"]} oprkTone? />   "vs DAL Sun 1:00 PM" (opponent tinted easy/hard),
//                                    "● Q3 8:17 · 21–17 vs NO" live, "W 27–24 vs DEN · Final", "Bye", "Free agent"
//   <RankLead rank={n | null} />     a list's rank in the lead column ("–" when unranked)
//   rowCols(row, keys?)              the number columns from PlayerRowData: "auto" (default) = OPRK · PROJ before his
//                                    game, PTS · PROJ once it has kicked off (PROJ rightmost, as on the Roster); or
//                                    explicit keys ["proj", "oprk", "pts"]
//   <PlayerDataRow row={PlayerRowData} lead?="acquire"|"owner"|"rank"|"none" rank? cols? line3? action? … />
//                                    PlayerRow wired from one PlayerRowData (search.ts playerRowsFor / the search API):
//                                    "acquire" (default) = YOU / the team code / our blue ⊕ (+ a claim's date), and line
//                                    2 names the owner only for a claim; "owner" = OwnerLead + no ⊕; "rank" = RankLead
//                                    with the full owner word on line 2; "none" = no lead, owner word on line 2.
//
// The card opens through today's PlayerCardButton (@/components/players/player-card), imported once below so the
// new player card (S4-F) replaces it in one place.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import type { ReactNode } from "react";
import { PlayerCardButton } from "@/components/players/player-card";
import { HeadshotBadge, InjuryLetter, OppLine, PosPill, RosterStat, fmtPoints } from "@/components/ui/fantasy";
import { NewsMark } from "@/components/ui/icons";
import type { PlayerRowData } from "@/lib/players/logic";
import type { OwnerWord } from "@/lib/players/logic";
import { cn, dashRecords } from "@/lib/utils";
import { AcquireLead } from "./player-actions";
import { OwnerLead, OwnerWordText, showOwnerWordInLeadList } from "./owner-word";

export interface PlayerRowPlayer {
  id: string;
  name: string;
  /** "J. Player": shown below 640px (the full name from sm) */
  short?: string;
  position: string;
  nflTeam: string | null;
  injury?: string | null;
  espnId?: string | null;
  /** a recent story: the news mark after the name */
  news?: boolean;
}

export interface PlayerRowCol {
  label: string;
  value: ReactNode;
  tone?: "good" | "bad" | "muted";
  title?: string;
}

export interface PlayerRowProps {
  player: PlayerRowPlayer;
  owner?: OwnerWord | null;
  line3?: ReactNode;
  /** line 3 may wrap to a second line instead of holding one 16px line (Research › Injuries' "Questionable · Shoulder LP") */
  line3Wrap?: boolean;
  cols?: PlayerRowCol[];
  lead?: ReactNode;
  action?: ReactNode;
  card?: boolean;
  bleed?: boolean;
  dim?: boolean;
  rowKey?: string;
  className?: string;
}

export function PlayerRow({ player, owner, line3, line3Wrap, cols, lead, action, card = true, bleed, dim, rowKey, className }: PlayerRowProps) {
  const def = player.position === "DEF";
  return (
    <div data-row={rowKey} className={cn("group/prow relative", bleed && "-mx-4 px-4", className)}>
      {card && (
        <PlayerCardButton
          playerId={player.id}
          playerName={player.name}
          className="absolute inset-0 z-0 rounded-none transition-colors duration-press focus-visible:ring-inset active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
        >
          <span className="sr-only">{player.name}</span>
        </PlayerCardButton>
      )}
      <div className={cn("pointer-events-none relative z-[1] flex min-h-16 items-center gap-2 border-b border-line py-1.5 group-last/prow:border-b-0", !card && "pointer-events-auto")}>
        {lead != null && <div className="pointer-events-auto mt-[3px] flex shrink-0 self-start">{lead}</div>}
        <HeadshotBadge
          variant="cutout"
          player={{ id: player.id, fullName: player.name, position: player.position, espnId: player.espnId ?? null }}
          nflTeam={player.nflTeam}
          size={48}
          className={cn("mt-[3px] self-start", dim && "opacity-60")}
        />
        <div className="min-w-0 flex-1 self-start pt-[5px]">
          <div className="flex h-[18px] min-w-0 items-center gap-1">
            <span title={player.name} className={cn("truncate text-headline", dim ? "text-muted" : "text-ink")}>
              {player.short ? (
                <>
                  <span className="sm:hidden">{player.short}</span>
                  <span className="hidden sm:inline">{player.name}</span>
                </>
              ) : (
                player.name
              )}
            </span>
            {player.news && <NewsMark size={12} className="shrink-0 text-news" title="Recent news" />}
          </div>
          <div className="flex h-[15px] min-w-0 items-center gap-1 text-footnote text-muted">
            <PosPill pos={player.position} />
            {!def && <span className="shrink-0">{player.nflTeam ?? "FA"}</span>}
            {def && player.nflTeam && <span className="shrink-0">{player.nflTeam}</span>}
            <InjuryLetter status={player.injury} />
            {owner && <OwnerWordText word={owner} className="min-w-0" />}
          </div>
          {line3 != null && line3 !== false && <div className={cn("mt-0.5 flex min-w-0 items-center text-footnote", line3Wrap ? "min-h-4" : "h-4")}>{line3}</div>}
        </div>
        {cols && cols.length > 0 && (
          <div className="flex shrink-0 items-center gap-1">
            {cols.slice(0, 2).map((c) => (
              <RosterStat key={c.label} label={c.label} value={c.value} tone={c.tone} title={c.title} />
            ))}
          </div>
        )}
        {action != null && <div className="pointer-events-auto -mr-1 flex shrink-0 items-center">{action}</div>}
      </div>
    </div>
  );
}

/**
 * Line 3 of a player row: this week's game from his NFL team's side. Before kickoff "vs DAL Sun 1:00 PM" (the opponent
 * tinted green / red by how easy or hard he is for the position), live "● Q3 8:17 · 21–17 vs NO", over "W 27–24 vs DEN
 * · Final", "Bye", "Free agent" (no NFL team). `compact`: before kickoff "vs DAL 1:00" (OppLine's compact form, this
 * week's games only); "narrow" takes it below 400px only.
 */
export function PlayerGameLine({
  game,
  oprkTone,
  compact,
  className,
}: {
  game: PlayerRowData["game"];
  oprkTone?: "easy" | "hard" | null;
  compact?: boolean | "narrow";
  className?: string;
}) {
  if (game.state === "bye")
    return <span className={cn("truncate text-footnote font-bold text-muted", className)}>{game.status === "Free agent" ? "Free agent" : "Bye"}</span>;
  if (game.state === "pre") {
    if (compact === "narrow")
      return (
        <>
          <OppLine opp={game.opp} when={game.status} difficulty={oprkTone ?? null} compact className={cn("min-w-0 min-[400px]:hidden", className)} />
          <OppLine opp={game.opp} when={game.status} difficulty={oprkTone ?? null} className={cn("min-w-0 max-[399px]:hidden", className)} />
        </>
      );
    return <OppLine opp={game.opp} when={game.status} difficulty={oprkTone ?? null} compact={!!compact} className={cn("min-w-0", className)} />;
  }
  if (game.state === "in")
    return (
      <span className={cn("block min-w-0 truncate text-footnote text-muted", className)}>
        <span aria-hidden className="text-live">
          ●{" "}
        </span>
        <b className="font-bold text-ink">{game.status}</b>
        {game.score && ` · ${dashRecords(game.score)}`} {game.opp}
      </span>
    );
  // a played game: "W 31–24 vs TEN · Final" (the narrow form drops "· Final" below 400px: the W/L already says it)
  return (
    <span className={cn("block min-w-0 truncate text-footnote text-muted", className)}>
      {game.score ? `${dashRecords(game.score)} ${game.opp}` : "Final"}
      {game.score && <span className={cn(compact === "narrow" && "max-[399px]:hidden")}> · Final</span>}
    </span>
  );
}

/** A list's rank in the 36px lead column ("–" when he has none): a readout figure. */
export function RankLead({ rank, className }: { rank: number | null | undefined; className?: string }) {
  return <span className={cn("t-figure flex h-[46px] w-9 items-center justify-center text-rank text-muted", className)}>{rank == null ? "–" : rank}</span>;
}

export type PlayerRowColKey = "proj" | "oprk" | "pts";

/**
 * The number columns for a PlayerRowData row. "auto": OPRK · PROJ before his game (OPRK green when the matchup is
 * easy, red when hard; "–" on a bye), PTS · PROJ once it has kicked off — PROJ always the rightmost figure, as on the
 * Roster rows (viewColumns in @/lib/team/format; V5).
 */
export function rowCols(row: PlayerRowData, keys: PlayerRowColKey[] | "auto" = "auto"): PlayerRowCol[] {
  const started = row.game.state === "in" || row.game.state === "post";
  const list: PlayerRowColKey[] = keys === "auto" ? (started ? ["pts", "proj"] : ["oprk", "proj"]) : keys;
  return list.slice(0, 2).map((k): PlayerRowCol => {
    if (k === "proj") return { label: "Proj", value: row.proj == null ? "–" : row.proj.toFixed(1), tone: row.proj == null ? "muted" : undefined, title: "This week's projection" };
    if (k === "pts") return { label: "Pts", value: row.pts == null ? "–" : fmtPoints(row.pts), tone: row.pts == null ? "muted" : undefined, title: "This week's points" };
    const o = row.oprk;
    return {
      label: "Oprk",
      value: o ? o.rank : "–",
      tone: !o ? "muted" : o.tone === "easy" ? "good" : o.tone === "hard" ? "bad" : undefined,
      title: o ? `Opponent rank against his position: ${o.rank} of ${o.of} (1 = toughest)` : "No game this week",
    };
  });
}

export interface PlayerDataRowProps {
  row: PlayerRowData;
  /** the lead column: "acquire" (YOU / team code / ⊕), "owner" (YOU / team code), "rank", "none" */
  lead?: "acquire" | "owner" | "rank" | "none";
  rank?: number | null;
  /** number columns: "auto" (default), explicit keys, or ready-made columns */
  cols?: PlayerRowColKey[] | "auto" | PlayerRowCol[];
  /** replaces the game line */
  line3?: ReactNode;
  /** PlayerRow's line3Wrap */
  line3Wrap?: boolean;
  action?: ReactNode;
  card?: boolean;
  bleed?: boolean;
  dim?: boolean;
  rowKey?: string;
  className?: string;
  /** client callers: after an add / claim from the ⊕ (the lead also refreshes the page) */
  onDone?: () => void;
  /** the game line's compact form before kickoff ("vs DAL 1:00"); "narrow" below 400px only (PlayerGameLine) */
  compactGame?: boolean | "narrow";
}

/** PlayerRow from one PlayerRowData (the search sheet, Research and Moves lists). */
export function PlayerDataRow({ row, lead = "acquire", rank, cols = "auto", line3, line3Wrap, action, card, bleed, dim, rowKey, className, onDone, compactGame }: PlayerDataRowProps) {
  const leadNode =
    lead === "rank" ? (
      <RankLead rank={rank} />
    ) : lead === "owner" ? (
      <OwnerLead word={row.owner} />
    ) : lead === "acquire" ? (
      row.owner.kind === "mine" || row.owner.kind === "team" ? (
        <OwnerLead word={row.owner} />
      ) : (
        <AcquireLead
          playerId={row.id}
          playerName={row.name}
          action={row.action}
          blockedReason={row.blockedReason}
          pendingClaim={row.pendingClaim}
          claim={row.claim}
          onDone={onDone}
        />
      )
    ) : null;
  const owner = lead === "acquire" || lead === "owner" ? (showOwnerWordInLeadList(row.owner) ? row.owner : null) : row.owner;
  const numberCols = Array.isArray(cols) && cols.length > 0 && typeof cols[0] === "object" ? (cols as PlayerRowCol[]) : rowCols(row, cols as PlayerRowColKey[] | "auto");
  return (
    <PlayerRow
      player={{ id: row.id, name: row.name, short: row.short, position: row.position, nflTeam: row.nflTeam, injury: row.injury, espnId: row.espnId, news: row.news }}
      owner={owner}
      line3={line3 ?? <PlayerGameLine game={row.game} oprkTone={row.oprk?.tone ?? null} compact={compactGame} />}
      line3Wrap={line3Wrap}
      cols={numberCols}
      lead={leadNode}
      action={action}
      card={card}
      bleed={bleed}
      dim={dim}
      rowKey={rowKey ?? `p-${row.id}`}
      className={className}
    />
  );
}
