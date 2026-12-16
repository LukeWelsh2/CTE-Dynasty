"use client";
// The Roster header's sheets: Teams ("View any roster", standings order), Waivers (priority, budget, the next claims
// run, your claims), News (your players' stories, newest first, outlet credits stripped by the loader) and More, titled
// with the team's name (the header is out of sight there, so its chips repeat the team's facts; every team page).
// Team names carry the manager's first name in front (TeamName, docs/DESIGN.md §4.4), except the Teams sheet rows,
// whose sub-line is the manager. More's matchup line follows live scores when the page passes `live` (the Roster: the
// live store's newer score.update for the matchup, read once hydrated, so the server's HTML is the props').
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Badge, ButtonCard, ButtonStack, EmptyRow, KeyChips, Note, StatTile, TeamLogo, TeamName } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { BarTotal, HeadshotBadge, SectionBar, YouTag } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { useHydrated, useLiveEvents } from "@/lib/realtime/client";
import type { ScoreUpdateEvent } from "@/lib/realtime/events";
import { liveMyMatchup } from "@/lib/realtime/live-merge";
import type { NewsSheetItem, TeamHeaderData, TeamsSheetRow, WaiversSheetData } from "@/lib/team/data";
import { formatKickoff } from "@/lib/team/format";
import { cn, fmtMoney, fmtPts, ordinal } from "@/lib/utils";
import { CapMeter } from "../bits";
import { useRosterView } from "./view-context";

/** A news row's photo: the cut-out headshot with the NFL logo (round photo / initials without an ESPN id). */
function PlayerLinkHeadshot({ player }: { player: NonNullable<NewsSheetItem["player"]> }) {
  return <HeadshotBadge variant="cutout" player={{ id: player.id, fullName: player.name, position: player.position, espnId: player.espnId }} nflTeam={player.nflTeam} size={48} />;
}

// ───────────────────────────── Teams ─────────────────────────────

export function TeamsSheet({
  open,
  onClose,
  teams,
  currentId,
  myTeamId,
}: {
  open: boolean;
  onClose: () => void;
  teams: TeamsSheetRow[];
  currentId: string;
  myTeamId: string | null;
  /**
   * commissioner with lineup powers. The sheet is for looking: every other team opens its page (/teams/[id]) for
   * everyone; commissioner editing stays behind the explicit Manage tile and Manage Another Team (/team?team=<id>).
   */
  manageOthers: boolean;
}) {
  const router = useRouter();
  if (!open) return null;
  const hrefFor = (id: string) => (id === myTeamId ? "/team" : `/teams/${id}`);
  return (
    <Modal open onClose={onClose} title="Teams" subtitle="View any roster">
      <SectionBar title="Standings" sticky={false} value={<BarTotal label="Teams" value={teams.length} />} />
      <ul className="divide-y divide-line">
        {teams.map((t) => {
          const current = t.id === currentId;
          return (
            <li key={t.id}>
              <Link
                href={hrefFor(t.id)}
                aria-current={current ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  onClose();
                  if (!current) router.push(hrefFor(t.id));
                }}
                className="flex min-h-16 items-center gap-3 py-2 active:bg-pressed-fill"
              >
                <span className="numeral w-5 shrink-0 text-right text-callout text-muted">{t.rank}</span>
                <TeamLogo team={t} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center">
                    {/* no first name in front: the sub-line under it is the manager (DESIGN.md §4.4) */}
                    <span className="truncate text-headline text-ink">{t.name}</span>
                    {t.id === myTeamId && <YouTag />}
                  </span>
                  {/* the rank is the row's leading number, so the sub-line doesn't say it again */}
                  <span className="block truncate text-footnote text-muted">
                    {t.manager} · {t.record}
                  </span>
                </span>
                {current && <Icon name="check" size={17} className="shrink-0 text-accent" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

// ───────────────────────────── Waivers ─────────────────────────────

export function WaiversSheet({
  open,
  onClose,
  team,
  data,
  timezone,
}: {
  open: boolean;
  onClose: () => void;
  /** the team whose waivers these are: the subtitle ("Avery - Gridiron Gang") */
  team: { id: string; name: string };
  data: WaiversSheetData;
  timezone: string;
}) {
  if (!open) return null;
  const run = data.nextRun ? formatKickoff(data.nextRun, timezone).replace(":00", "") : null;
  return (
    <Modal open onClose={onClose} title="Waivers" subtitle={<TeamName team={team} />}>
      <div className={cn("grid gap-2", [data.priority, data.budget, true].filter(Boolean).length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {data.priority && <StatTile label="Priority" value={ordinal(data.priority.rank)} sub={`of ${data.priority.of}`} />}
        {data.budget && <StatTile label="Budget" value={data.budget.remaining == null ? "—" : fmtMoney(data.budget.remaining)} sub={data.budget.remaining == null ? "Not set yet" : `of ${fmtMoney(data.budget.total)}`} />}
        <StatTile label="Claims Run" value={run ?? "On Demand"} sub={run ? "League time" : "When the commissioner runs them"} />
      </div>
      <ButtonStack className="mt-4">
        <ButtonCard href="/moves?seg=waivers" title="Find Players" icon={<Icon name="magnifier" size={18} />} />
      </ButtonStack>
      <section className="mt-4">
        <SectionBar title="Your Claims" sticky={false} value={data.claims.length ? <BarTotal label="Pending" value={data.claims.length} /> : undefined} />
        {data.claims.length ? (
          <ul className="divide-y divide-line">
            {data.claims.map((c) => (
              <li key={c.id} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <Link href={`/players/${c.add.id}`} className="block truncate text-headline text-ink">
                    Add {c.add.name}
                  </Link>
                  <span className="block truncate text-footnote text-muted">
                    {c.add.position} {c.add.nflTeam ?? "FA"}
                    {c.drop ? ` · drop ${c.drop.name}` : ""}
                  </span>
                </span>
                {c.bid != null && <span className="numeral shrink-0 text-headline text-ink">{fmtMoney(c.bid)}</span>}
              </li>
            ))}
          </ul>
        ) : (
          // one Find Players entry point: the button card above
          <EmptyRow icon={<Icon name="clock" size={20} />} title="No Pending Claims" sub="Your bids show here until claims run." />
        )}
      </section>
      <div className="mt-3 flex justify-end">
        <Link href="/waivers" className="text-callout text-accent">
          All Waivers ›
        </Link>
      </div>
    </Modal>
  );
}

// ───────────────────────────── News ─────────────────────────────

export function NewsSheet({ open, onClose, items, total, timezone }: { open: boolean; onClose: () => void; items: NewsSheetItem[]; total: number; timezone: string }) {
  if (!open) return null;
  const when = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: timezone }).format(new Date(iso));
    } catch {
      return iso.slice(0, 10);
    }
  };
  return (
    <Modal open onClose={onClose} title="News" subtitle="Your players, newest first">
      <SectionBar title="Your Players" sticky={false} value={<BarTotal label="Stories" value={total} />} />
      {items.length ? (
        <ul className="divide-y divide-line">
          {items.map((n) => (
            <li key={n.id}>
              <Link href={n.player ? `/players/${n.player.id}?tab=news` : "/research"} onClick={onClose} className="flex min-h-16 items-center gap-3 py-2 active:bg-pressed-fill">
                {n.player ? <PlayerLinkHeadshot player={n.player} /> : <span className="h-12 w-12 shrink-0 rounded-full bg-sunken" />}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-headline text-ink">{n.headline}</span>
                  <span className="block truncate text-footnote text-muted">
                    {n.player ? `${n.player.name} · ` : ""}
                    {when(n.publishedAt)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyRow icon={<Icon name="newsDoc" size={20} />} title="No Stories Yet" sub="News about your players shows here." />
      )}
      <div className="mt-3 flex justify-end">
        <Link href="/research" className="text-callout text-accent">
          All News ›
        </Link>
      </div>
    </Modal>
  );
}

// ───────────────────────────── More ─────────────────────────────

export interface MoreLinks {
  insights: string;
  contracts: string;
  picks: string;
  keepers: string | null;
  /** /transactions?team=<id> */
  transactions: string;
  /** this week's matchup (null: a bye / no matchup) */
  matchup: string | null;
  /** commissioner with lineup powers: manage another team (keeps ?team=) */
  manageAnother: boolean;
}

export function MoreSheet({
  open,
  onClose,
  data,
  links,
  commishNote,
  onManageAnother,
  live,
}: {
  open: boolean;
  onClose: () => void;
  data: TeamHeaderData;
  links: MoreLinks;
  commishNote?: ReactNode;
  onManageAnother?: () => void;
  /** the matchup line follows live scores: the league and the page's render clock (asOf, see @/lib/realtime/live-store) */
  live?: { leagueId: string; asOf: number };
}) {
  const { view, setView, views } = useRosterView();
  const hydrated = useHydrated();
  // while open: a score.update for this matchup redraws the line (the store already holds it when the handler runs)
  const liveId = open && live && data.matchup ? data.matchup.id : null;
  const [, setTick] = useState(0);
  useLiveEvents([liveId && live ? `league:${live.leagueId}` : null], (e) => {
    if (e.type === "score.update" && (e.data as ScoreUpdateEvent).matchupId === liveId) setTick((n) => n + 1);
  });
  if (!open) return null;
  const { team } = data;
  const chips = [
    { label: "Record", value: data.record },
    ...(data.streak ? [{ label: "Streak", value: data.streak, tone: data.streak.startsWith("W") ? ("win" as const) : data.streak.startsWith("L") ? ("loss" as const) : undefined }] : []),
    ...(data.faab !== null ? [{ label: "Waiver Budget", shortLabel: "Budget", value: data.faabUnknown ? "—" : fmtMoney(data.faab) }] : []),
  ];
  const chips2 = [
    { label: "PF", value: fmtPts(data.pointsFor, 1) },
    { label: "PA", value: fmtPts(data.pointsAgainst, 1) },
    ...(data.rank !== null ? [{ label: "Rank", value: `${ordinal(data.rank)}` }] : []),
  ];
  const counts = [
    { label: "Active", value: `${data.limits.active}/${data.limits.maxActive}`, tone: data.limits.active > data.limits.maxActive ? ("loss" as const) : undefined },
    ...(data.limits.irSlots > 0 ? [{ label: "IR", value: `${data.limits.ir}/${data.limits.irSlots}` }] : []),
    ...(data.limits.taxiSlots > 0 ? [{ label: "Taxi", value: `${data.limits.taxi}/${data.limits.taxiSlots}` }] : []),
  ];
  const go = () => onClose();
  const m = hydrated && live ? liveMyMatchup(data.matchup, live.leagueId, live.asOf) : data.matchup;
  // "vs Blake - Rival Team · Proj 101.2–98.4" (the opponent's manager first name in front, the line truncating at its end)
  const matchupLine = m ? (
    <>
      {m.opp ? (
        <>
          vs <TeamName team={m.opp} wrap />
        </>
      ) : (
        "Bye"
      )}
      {" · "}
      {m.status === "UPCOMING" ? `Proj ${fmtPts(m.me.projected, 1)}${m.opp ? `–${fmtPts(m.opp.projected, 1)}` : ""}` : `${fmtPts(m.me.score)}${m.opp ? `–${fmtPts(m.opp.score)}` : ""}`}
    </>
  ) : undefined;
  return (
    // titled with the team (I-123): only the top bar's menu sheet is "More"
    <Modal open onClose={onClose} title={team.name} subtitle="Team facts and pages">
      {commishNote && (
        <Note className="pt-0">
          <Badge variant="status" tone="warn" className="mr-1.5 align-[1px]">
            Commissioner Mode
          </Badge>
          {commishNote}
        </Note>
      )}
      <div className="space-y-1">
        {/* content-sized chips (prototype): "WAIVER BUDGET: $73" needs more room than "STREAK: L2" */}
        <KeyChips items={chips} fit="content" />
        <KeyChips items={chips2} fit="content" />
        <KeyChips items={counts} fit="content" />
      </div>
      {data.cap && (
        <div className="mt-3">
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-footnote text-muted">
            <span className="t-label">Salary Cap</span>
            <span className="numeral">
              <b className="font-bold text-ink">{fmtMoney(data.cap.committed)}</b> of {fmtMoney(data.cap.cap)}
              {data.cap.deadMoney > 0 && <span className="text-loss"> · {fmtMoney(data.cap.deadMoney)} dead</span>}
              <span className={cn("font-bold", data.cap.space < 0 ? "text-loss" : "text-win")}> · {data.cap.space < 0 ? `${fmtMoney(-data.cap.space)} over` : `${fmtMoney(data.cap.space)} room`}</span>
            </span>
          </div>
          <CapMeter committed={data.cap.committed} deadMoney={data.cap.deadMoney} cap={data.cap.cap} />
          {data.cap.bySeason[1] && (
            <div className="mt-1.5 text-footnote text-muted">
              {data.cap.bySeason[1].season} committed: <b className="numeral font-bold text-ink">{fmtMoney(data.cap.bySeason[1].committed)}</b>
            </div>
          )}
        </div>
      )}
      {team.motto && <Note>“{team.motto}”</Note>}
      <ButtonStack className="mt-4" label="Team pages">
        {views.includes("contracts") && (
          <ButtonCard
            title="Show Contracts on Roster"
            subtitle="Salary and years left on each row"
            icon={<Icon name="calcCircle" size={20} />}
            checked={view === "contracts" ? true : undefined}
            onClick={() => {
              setView("contracts");
              onClose();
            }}
          />
        )}
        <ButtonCard href={links.contracts} title="Contracts & Cap" icon={<Icon name="book" size={20} />} />
        <ButtonCard href={links.insights} title="Lineup Insights" icon={<Icon name="researchBars" size={20} />} />
        <ButtonCard href={links.picks} title="Draft Picks" icon={<Icon name="checkCircle" size={20} />} />
        {links.keepers && <ButtonCard href={links.keepers} title="Keepers" icon={<Icon name="lock" size={18} />} />}
        <ButtonCard href={links.transactions} title="Transactions" icon={<Icon name="clock" size={18} />} />
        {links.matchup && <ButtonCard href={links.matchup} title={m ? `Week ${m.week} Matchup` : "My Matchup"} subtitle={matchupLine} icon={<Icon name="vsBox" size={20} />} />}
        <ButtonCard href="/trades/new" title="Propose a Trade" icon={<Icon name="moves" size={18} />} />
        <ButtonCard href="/teams" title="All Teams" icon={<Icon name="trophy" size={20} />} />
        <ButtonCard href="/teams/grid" title="Roster Grid" icon={<Icon name="scoresCircle" size={20} />} />
        <ButtonCard href="/settings/profile" title="Team Settings" icon={<Icon name="more" size={20} />} />
        {links.manageAnother && onManageAnother && (
          <ButtonCard
            title="Manage Another Team"
            subtitle="Commissioner: set any team's lineup"
            icon={<Icon name="jersey" size={20} />}
            onClick={() => {
              go();
              onManageAnother();
            }}
          />
        )}
      </ButtonStack>
    </Modal>
  );
}
