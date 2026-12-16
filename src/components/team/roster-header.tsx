"use client";
// The Roster tab's team header (docs/DESIGN.md §6.2, prototype `.rhead`): a 56px team disc, the team name in italic
// caps (t-display-sm) as a button with ▾ that opens the Teams sheet, status line 2 "manager · W–L · Nth place", line 3
// "$X cap room · $Y waiver budget", then the quick tiles: Contracts · Trades · Waivers · News · More (I-133: the
// Contracts tile replaces Add, which repeated the Moves tab; it reads "Cap", or "Salary" without a cap, because
// "Contracts" clips in a five-across phone tile even at 430px). Below md the tiles are their own grid row; from md they are one row of
// 40px tiles (QuickTiles compact), and from lg they sit in the header row beside the name. The team name is the page's
// title in the phone top bar once the header scrolls away, with the team's abbreviation as the short form (a long
// name never clips there). The name has no manager first name in front (docs/DESIGN.md §4.4): line 2 under it is the
// manager; the sheets it opens carry the "Avery - Gridiron Gang" form (TeamName). Commissioner mode: a status badge
// on line 2's row and the note above the header.
//
// ┌─ FROZEN PROPS (S2-A → S2-B) ──────────────────────────────────────────────────────────────────────────────────────┐
// │ <RosterHeader data teams myTeamId manageOthers variant? line3? tiles? commishNote? sheets? onManageAnother? />     │
// │   data           TeamHeaderData (@/lib/team/data, loadTeamPage().header / loadTeamHeader)                        │
// │   teams          TeamsSheetRow[] in standings order (loadTeamPage().teams) — the Teams sheet                       │
// │   myTeamId       the viewer's team (YOU tag, "mine" → /team)                                                     │
// │   manageOthers   commissioner with commissioner.canEditLineups (the More sheet's Manage Another Team); the Teams   │
// │                  sheet opens every other team's page (/teams/[id]) for everyone                                    │
// │   variant        "mine" (default): Contracts · Trades · Waivers · News · More, line 3 cap room · waiver budget;   │
// │                  "other": line 3 cap room · division, tiles from `tiles` (default My Team · Trades)              │
// │   line3          replaces line 3 (any node)                                                                      │
// │   tiles          replaces the quick tiles (QuickTile[] from @/components/ui/tiles; 3–5 of them)                   │
// │   commishNote    commissioner mode note shown above the header                                                   │
// │   sheets         variant "mine": { waivers, news, links, timezone, live? } for the Waivers / News / More sheets   │
// │   onManageAnother the More sheet's "Manage Another Team" (opens the Teams sheet when omitted)                     │
// └───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Badge, TeamLogo, TeamName } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import { usePublishContext } from "@/components/ui/shell-context";
import { QuickTiles, type QuickTile } from "@/components/ui/tiles";
import { managerLabel } from "@/lib/manager-label";
import type { NewsSheetItem, TeamHeaderData, TeamsSheetRow, WaiversSheetData } from "@/lib/team/data";
import { cn, fmtMoney, ordinal } from "@/lib/utils";
import { MoreSheet, NewsSheet, TeamsSheet, WaiversSheet, type MoreLinks } from "./sheets/header-sheets";

export type { MoreLinks } from "./sheets/header-sheets";

export interface RosterHeaderSheets {
  waivers: WaiversSheetData;
  news: { items: NewsSheetItem[]; total: number };
  links: MoreLinks;
  timezone: string;
  /** the More sheet's matchup line follows live scores (the league and the page's asOf, @/lib/realtime/live-store) */
  live?: { leagueId: string; asOf: number };
}

export interface RosterHeaderProps {
  data: TeamHeaderData;
  teams: TeamsSheetRow[];
  myTeamId: string | null;
  manageOthers: boolean;
  variant?: "mine" | "other";
  line3?: ReactNode;
  tiles?: QuickTile[];
  /** commissioner mode note above the header (a sentence; may name the team with <TeamName wrap />) */
  commishNote?: ReactNode;
  sheets?: RosterHeaderSheets;
  onManageAnother?: () => void;
}

type SheetKey = "teams" | "waivers" | "news" | "more" | null;

/** "$4 cap room · $73 waiver budget" (360px: "$4 cap · $73 budget"); either part is left out when the league has none. */
export function CapBudgetLine({ cap, budget, budgetUnknown }: { cap: number | null; budget: number | null; budgetUnknown?: boolean }) {
  const parts: ReactNode[] = [];
  if (cap != null)
    parts.push(
      <span key="cap" className={cn(cap < 0 && "font-bold text-loss")}>
        {cap < 0 ? `${fmtMoney(-cap)} over` : fmtMoney(cap)}
        {cap < 0 ? (
          <>
            <span className="hidden min-[390px]:inline"> the cap</span>
          </>
        ) : (
          <>
            {" "}
            <span className="hidden min-[390px]:inline">cap room</span>
            <span className="min-[390px]:hidden">cap</span>
          </>
        )}
      </span>,
    );
  if (budget != null || budgetUnknown)
    parts.push(
      <span key="budget">
        {budgetUnknown ? "—" : fmtMoney(budget ?? 0)} <span className="hidden min-[390px]:inline">waiver </span>budget
      </span>,
    );
  if (!parts.length) return null;
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          {p}
        </span>
      ))}
    </>
  );
}

export function RosterHeader({ data, teams, myTeamId, manageOthers, variant = "mine", line3, tiles, commishNote, sheets, onManageAnother }: RosterHeaderProps) {
  const [open, setOpen] = useState<SheetKey>(null);
  const { team, owner } = data;
  // the phone top bar's title once the large title has scrolled away: no manager line is near it there, so it names
  // the manager (§4.4) — memoized, so the shell is not re-published on every render
  const barTitle = useMemo(() => <TeamName team={{ id: team.id, name: team.name }} />, [team.id, team.name]);
  // the bar's short form (H15, C1): "Marcus - Helmet to Helmet" is wider than the bar's room at 360, so every team
  // publishes its abbreviation ("H2H") for a narrow bar
  const titleRef = usePublishContext({ title: barTitle, shortTitle: team.abbrev || undefined });
  const close = () => setOpen(null);
  const mine = variant === "mine";

  const manager = owner?.name ?? managerLabel(data.team);
  const line2 = [manager, data.record, data.rank != null ? `${ordinal(data.rank)} place` : null].filter(Boolean).join(" · ");
  const third =
    line3 ??
    (mine ? (
      <CapBudgetLine cap={data.cap ? data.cap.space : null} budget={data.faab} budgetUnknown={data.faab !== null && data.faabUnknown} />
    ) : (
      <>
        {data.cap && <CapBudgetLine cap={data.cap.space} budget={null} />}
        {data.cap && data.divisionName && " · "}
        {data.divisionName && `${data.divisionName} division`}
      </>
    ));

  const defaultTiles: QuickTile[] = mine
    ? [
        // Contracts & Cap (I-133). "Contracts" is wider than a phone tile at every width (69px of 51–65), so on phones
        // the tile says the page's other word: "Cap" (or "Salary" in a league without a cap); from md the compact chip
        // has room for "Contracts"
        { label: "Contracts", shortLabel: data.cap ? "Cap" : "Salary", icon: "calcCircle", href: sheets?.links.contracts ?? "/team/contracts" },
        { label: "Trades", icon: "movesCircle", href: "/moves?seg=trades" },
        { label: "Waivers", icon: "clock", onClick: () => setOpen("waivers"), disabled: !sheets, disabledReason: "Waivers aren't available here." },
        { label: "News", icon: "newsDoc", onClick: () => setOpen("news"), disabled: !sheets, disabledReason: "News isn't available here." },
        { label: "More", icon: "moreCircle", onClick: () => setOpen("more"), disabled: !sheets, disabledReason: "Nothing more here." },
      ]
    : [
        { label: "My Team", icon: "jersey", href: "/team" },
        { label: "Trades", icon: "movesCircle", href: `/trades/new?team=${encodeURIComponent(team.id)}` },
      ];
  const tileList = tiles ?? defaultTiles;
  const cols = (Math.min(5, Math.max(3, tileList.length)) as 3 | 4 | 5);

  return (
    <header className="mb-4">
      {commishNote && (
        <div className="mb-3 flex items-start gap-2 rounded-card px-3 py-2 text-footnote text-ink ring-1 ring-line" role="note">
          <Icon name="info" size={14} className="mt-px shrink-0 text-accent" />
          <span className="min-w-0">{commishNote}</span>
        </div>
      )}
      {/* below lg the tiles wrap to their own row (w-full); from lg they share the header row with the name */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 lg:flex-nowrap">
        <TeamLogo team={team} size={56} />
        <div className="min-w-0 flex-1">
          <h1 ref={titleRef} className="min-w-0">
            <button
              type="button"
              onClick={() => setOpen("teams")}
              data-team-switcher=""
              aria-haspopup="dialog"
              aria-label={`Switch team, now ${team.name}`}
              className="-my-1 flex min-h-8 max-w-full items-center gap-1 rounded-md text-left t-display-sm text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="truncate t-italic-pad">{team.name}</span>
              <Icon name="chevronDown" size={16} strokeWidth={2.25} className="shrink-0" />
            </button>
          </h1>
          {/* the commissioner badge wraps under the status words when both don't fit (a phone), so neither truncates */}
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 t-status text-muted">
            <span className="min-w-0 truncate">
              {owner ? (
                <Link href={`/managers/${owner.id}`} className="hover:text-ink hover:underline">
                  {manager}
                </Link>
              ) : (
                manager
              )}
              {line2.slice(manager.length)}
            </span>
            {commishNote && <Badge variant="status" tone="warn">Commissioner Mode</Badge>}
          </p>
          {third && <p className="numeral truncate t-status text-muted">{third}</p>}
        </div>
        <nav aria-label="Team shortcuts" className="w-full lg:w-auto lg:shrink-0">
          <QuickTiles items={tileList} cols={cols} compact className="sm:max-w-[560px] md:max-w-none" />
        </nav>
      </div>

      <TeamsSheet open={open === "teams"} onClose={close} teams={teams} currentId={team.id} myTeamId={myTeamId} manageOthers={manageOthers} />
      {sheets && (
        <>
          <WaiversSheet open={open === "waivers"} onClose={close} team={team} data={sheets.waivers} timezone={sheets.timezone} />
          <NewsSheet open={open === "news"} onClose={close} items={sheets.news.items} total={sheets.news.total} timezone={sheets.timezone} />
          <MoreSheet
            open={open === "more"}
            onClose={close}
            data={data}
            links={sheets.links}
            commishNote={commishNote}
            onManageAnother={onManageAnother ?? (() => setOpen("teams"))}
            live={sheets.live}
          />
        </>
      )}
    </header>
  );
}
