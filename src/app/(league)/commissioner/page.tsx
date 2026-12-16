// Commissioner home — "What needs my attention as commissioner?" (docs/DESIGN.md page anatomy).
// Title + CommishNav → the to-do list (its bar counts the items; each row links to the tool that fixes it) →
// shortcuts the tabs don't cover → this week's lineup problems (phones: tap a team for its injured / bye starters) →
// deadlines and the five newest actions. Policy wording lives in the ⓘ sheets; the settings version and date live
// on League Settings (its kicker), the league week on Season.
import Link from "next/link";
import type { Metadata } from "next";
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  DollarSign,
  Megaphone,
  MessageSquarePlus,
  PlayCircle,
  ShieldAlert,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { requireCommissioner } from "@/lib/league";
import { Badge, BarTotal, ButtonCard, ButtonStack, Note, PageHeader, Panel, SeeAll, TeamName } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { CommishNav } from "@/components/commissioner/commish-nav";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { auditDetail, auditLabel, loadDashboard } from "@/lib/commissioner/dashboard";
import { LUXURY_TAX_PAID_AS } from "@/lib/commissioner/roster-logic";
import { upcomingDeadlines } from "@/lib/commissioner/deadlines";
import { fmtDateTime } from "@/lib/commissioner/time";
import { jobTitle } from "@/lib/jobs/registry";
import { cn, fmtMoney, timeAgo } from "@/lib/utils";

const PAGE = PAGE_TITLES["/commissioner"];
export const metadata: Metadata = { title: PAGE.title };

const PHASE_LABEL: Record<string, string> = { PRESEASON: "Preseason", REGULAR: "Regular Season", PLAYOFFS: "Playoffs", OFFSEASON: "Offseason", KEEPER: "Keeper Window" };

// What each league rule actually does today (same wording as the rulebook, @/lib/commissioner/rulebook): the site
// applies ZERO_POINTS (scoreboard) and DUES luxury tax (dues ledger); everything else is the commissioner's to apply.
const ILLEGAL_POLICY: Record<string, string> = {
  BLOCK_MOVES: "Other moves aren't blocked automatically: fix the roster or resolve it with the manager.",
  ZERO_POINTS: "League rule: a team over a limit while a week is being played scores zero that week.",
  COMMISSIONER: "League rule: the commissioner resolves illegal rosters.",
};
const FLOOR_PENALTY: Record<string, string> = {
  NONE: "",
  CHARGE_DIFFERENCE: " The commissioner charges the shortfall as dead money.",
  FORFEIT_PICK: " Teams under the floor forfeit a draft pick (applied by the commissioner).",
};

const TONE_ICON = { red: "bg-loss/10 text-loss", amber: "bg-warn/15 text-warn", blue: "bg-accent/10 text-accent" } as const;

/** One to-do: the whole row links to the tool that resolves it. */
function AlertItem({ tone, icon, title, children, href, cta }: { tone: keyof typeof TONE_ICON; icon: React.ReactNode; title: React.ReactNode; children?: React.ReactNode; href: string; cta: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-start gap-3 py-3 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken">
        <span className={cn("mt-px flex h-8 w-8 shrink-0 items-center justify-center rounded-full", TONE_ICON[tone])} aria-hidden>
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-headline text-ink">{title}</span>
          {children && <span className="mt-0.5 line-clamp-2 text-footnote text-muted">{children}</span>}
        </span>
        <span className="mt-1.5 inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-footnote font-semibold text-accent">
          {cta}
          <ChevronRight size={14} aria-hidden />
        </span>
      </Link>
    </li>
  );
}

/**
 * "Avery - Gridiron Gang, Blair - Harbor Hawks": teams in an alert line, each with its manager's first name (§4.4). The
 * line is a 12px regular footnote, so the team names step up to 500 and the regular first names still read lighter.
 */
function TeamList({ teams }: { teams: { id: string; name: string }[] }) {
  return (
    <>
      {teams.map((t, i) => (
        <span key={t.id}>
          {i ? ", " : ""}
          <TeamName team={t} wrap className="font-medium" />
        </span>
      ))}
    </>
  );
}

// shortcuts to the tools inside a page that the CommishNav tabs don't reach in one tap (Settings, Scoring and Trades
// are tabs, so they are not repeated here)
const QUICK = [
  { href: "/commissioner/members#invite", label: "Invite a Manager", icon: UserPlus },
  { href: "/commissioner/rosters#add", label: "Add or Drop a Player", icon: Users },
  { href: "/commissioner/schedule#adjust", label: "Adjust a Score", icon: CalendarDays },
  { href: "/commissioner/system#announce", label: "Post an Announcement", icon: Megaphone },
  { href: "/commissioner/system#jobs", label: "Run a Job", icon: PlayCircle },
];

export default async function CommissionerHomePage() {
  const ctx = await requireCommissioner();
  const { league, settings, week } = ctx;
  const tz = settings.general.timezone;
  const d = await loadDashboard(ctx);
  // niche.minimumStartersOrForfeit only decides regular season games (the dashboard flags only those)
  const forfeits = d.lineupAlerts.filter((l) => l.forfeitRisk);
  const alertCount =
    (d.tradesAwaiting ? 1 : 0) +
    d.teamAlerts.length +
    d.underFloor.length +
    (d.overSoftCap.length ? 1 : 0) +
    (d.unclaimedTeams.length ? 1 : 0) +
    d.failedJobs.length +
    (d.unpaidDues.length ? 1 : 0) +
    (d.lineupAlerts.some((l) => l.empty) ? 1 : 0) +
    (forfeits.length ? 1 : 0) +
    (d.newFeedback ? 1 : 0);
  const deadlines = upcomingDeadlines(settings, { now: new Date(), week });
  const phase = PHASE_LABEL[league.phase] ?? league.phase;
  const inSeason = league.phase === "REGULAR" || league.phase === "PLAYOFFS";

  const attention = (
    <Panel
      variant="bar"
      id="attention"
      title="Needs Attention"
      actions={alertCount ? <BarTotal label="Items" value={alertCount} /> : <BarTotal label="Status" value="All Clear" />}
      info={
        <>
          <p>Every row opens the tool that fixes it.</p>
          <p>
            <b>Illegal rosters.</b> {ILLEGAL_POLICY[settings.roster.illegalRosterPolicy]}
          </p>
          {settings.salaryCap.enabled && settings.salaryCap.floor > 0 && (
            <p>
              <b>Salary floor.</b> Teams must carry at least {fmtMoney(settings.salaryCap.floor)}.{FLOOR_PENALTY[settings.salaryCap.floorPenalty]}
            </p>
          )}
          {settings.salaryCap.enabled && settings.salaryCap.capType === "SOFT" && (
            <p>
              <b>Soft cap.</b>{" "}
              {settings.salaryCap.luxuryTaxRate > 0 ? `Luxury tax is ${settings.salaryCap.luxuryTaxRate}× the overage, ${LUXURY_TAX_PAID_AS[settings.salaryCap.luxuryTaxPaidAs]}.` : "The luxury tax rate is 0, so overages cost nothing."}
            </p>
          )}
        </>
      }
    >
      {alertCount === 0 && d.lineupAlerts.length === 0 ? (
        <div className="flex items-center gap-3 py-4 text-callout text-muted">
          <CheckCircle2 className="shrink-0 text-win" size={22} aria-hidden /> Trades, rosters, cap and jobs are all fine.
        </div>
      ) : alertCount === 0 ? (
        <div className="flex items-center gap-3 py-4 text-callout text-muted">
          <CheckCircle2 className="shrink-0 text-win" size={22} aria-hidden /> Nothing to fix. Lineup notes are below.
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {d.tradesAwaiting > 0 && (
            <AlertItem tone="red" icon={<ArrowLeftRight size={16} />} title={`${d.tradesAwaiting} trade${d.tradesAwaiting === 1 ? "" : "s"} to review`} href="/commissioner/trades" cta="Review">
              Accepted by every team; they process once you approve.
            </AlertItem>
          )}
          {d.tradesVoting > 0 && <AlertItem tone="blue" icon={<ArrowLeftRight size={16} />} title={`${d.tradesVoting} trade${d.tradesVoting === 1 ? "" : "s"} in the league vote`} href="/commissioner/trades" cta="View" />}
          {d.teamAlerts.map((t) => (
            <AlertItem
              key={t.teamId}
              tone="red"
              icon={<ShieldAlert size={16} />}
              title={
                <>
                  <TeamName team={{ id: t.teamId, name: t.team }} wrap />: illegal roster
                </>
              }
              href={`/commissioner/rosters?team=${t.teamId}`}
              cta="Fix"
            >
              {t.problems.join(" ")}
              {settings.salaryCap.enabled ? ` Cap: ${fmtMoney(t.committed)} committed (${fmtMoney(t.space)} space).` : ""}
            </AlertItem>
          ))}
          {d.underFloor.map((t) => (
            <AlertItem
              key={t.teamId}
              tone="amber"
              icon={<DollarSign size={16} />}
              title={
                <>
                  <TeamName team={{ id: t.teamId, name: t.team }} wrap /> is under the {fmtMoney(settings.salaryCap.floor)} floor
                </>
              }
              href="/commissioner/rosters"
              cta="Rosters"
            >
              {fmtMoney(t.committed)} committed.{FLOOR_PENALTY[settings.salaryCap.floorPenalty]}
            </AlertItem>
          ))}
          {d.overSoftCap.length > 0 && (
            <AlertItem
              tone="amber"
              icon={<DollarSign size={16} />}
              title={`${d.overSoftCap.length} team${d.overSoftCap.length === 1 ? " is" : "s are"} over the ${fmtMoney(settings.salaryCap.cap)} soft cap`}
              href="/commissioner/rosters"
              cta="Rosters"
            >
              {d.overSoftCap.map((t) => `${t.abbrev} +${fmtMoney(t.over)}${t.tax ? ` (tax ${fmtMoney(t.tax)})` : ""}`).join(", ")}
            </AlertItem>
          )}
          {forfeits.length > 0 && (
            <AlertItem tone="red" icon={<AlertTriangle size={16} />} title={`${forfeits.length} team${forfeits.length === 1 ? "" : "s"} below the ${settings.niche.minimumStartersOrForfeit}-starter minimum`} href="#lineups" cta="Details">
              Would forfeit Week {week} as set: {forfeits.map((l) => `${l.abbrev} (${l.playing} playing)`).join(", ")}
            </AlertItem>
          )}
          {d.lineupAlerts.some((l) => l.empty) && (
            <AlertItem tone="amber" icon={<AlertTriangle size={16} />} title={`Empty starting slots in Week ${week}`} href="#lineups" cta="Details">
              {d.lineupAlerts
                .filter((l) => l.empty)
                .map((l) => `${l.abbrev} (${l.empty})`)
                .join(", ")}
            </AlertItem>
          )}
          {d.unclaimedTeams.length > 0 && (
            <AlertItem tone="amber" icon={<UserPlus size={16} />} title={`${d.unclaimedTeams.length} team${d.unclaimedTeams.length === 1 ? " has" : "s have"} no manager`} href="/commissioner/members" cta="Invite">
              <TeamList teams={d.unclaimedTeams} /> · {d.openInvites} open invite{d.openInvites === 1 ? "" : "s"}
            </AlertItem>
          )}
          {d.failedJobs.map((j) => (
            <AlertItem key={j.name} tone="red" icon={<XCircle size={16} />} title={`${jobTitle(j.name)} job failed ${j.count}× in 24 hours`} href="/commissioner/system#jobs" cta="System">
              Last failure {timeAgo(j.lastAt, tz)}
              {j.message ? `: ${j.message.slice(0, 160)}` : ""}
            </AlertItem>
          ))}
          {d.newFeedback > 0 && (
            <AlertItem tone="blue" icon={<MessageSquarePlus size={16} />} title={`${d.newFeedback} new feedback report${d.newFeedback === 1 ? "" : "s"}`} href="/commissioner/feedback?status=new" cta="Triage">
              Sent with Send Feedback; mark each Planned, Fixed or Won&apos;t Fix.
            </AlertItem>
          )}
          {d.unpaidDues.length > 0 && (
            <AlertItem tone="blue" icon={<DollarSign size={16} />} title={`${d.unpaidDues.length} team${d.unpaidDues.length === 1 ? "" : "s"} owe ${fmtMoney(settings.general.leagueDues)} dues`} href="/commissioner/members#dues" cta="Dues">
              {settings.general.duesDueDate ? `Due ${fmtDateTime(settings.general.duesDueDate, tz, { dateOnly: true })} · ` : ""}
              <TeamList teams={d.unpaidDues} />
            </AlertItem>
          )}
        </ul>
      )}
      {d.overCapAllowed.length > 0 && (
        <ul className="border-t border-line">
          <AlertItem
            tone="blue"
            icon={<DollarSign size={16} />}
            title={`${d.overCapAllowed.length} team${d.overCapAllowed.length === 1 ? " is" : "s are"} over the ${fmtMoney(d.overCapAllowed[0]!.ceiling)} cap (allowed now)`}
            href="/commissioner/rosters"
            cta="Rosters"
          >
            {d.overCapAllowed.map((t) => `${t.abbrev} +${fmtMoney(t.over)}`).join(", ")}. {d.overCapAllowed[0]!.why}
          </AlertItem>
        </ul>
      )}
    </Panel>
  );

  const quick = (
    <Panel variant="bar" title="Shortcuts">
      <ButtonStack label="Shortcuts" className="pt-1">
        {QUICK.map((q) => {
          const Icon = q.icon;
          return <ButtonCard key={q.href} href={q.href} title={q.label} icon={<Icon aria-hidden />} />;
        })}
        {d.pendingClaims > 0 && <ButtonCard href="/waivers" title="Waivers" detail={`${d.pendingClaims} pending claim${d.pendingClaims === 1 ? "" : "s"}`} icon={<ArrowLeftRight aria-hidden />} />}
      </ButtonStack>
    </Panel>
  );

  const lineups = inSeason ? (
    <Panel
      variant="bar"
      id="lineups"
      title={`Week ${week} Lineups`}
      actions={d.lineupAlerts.length ? <BarTotal label="With Notes" value={d.lineupAlerts.length} /> : undefined}
      info={<p>Teams with an empty starting slot, a starter ruled out, or a starter on a bye week.</p>}
    >
      {d.lineupAlerts.length ? (
        <>
          {/* phones: one row per team, tap for the injured / bye starters */}
          <ul className="divide-y divide-line md:hidden">
            {d.lineupAlerts.map((l) => (
              <li key={l.teamId}>
                <details className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <TeamName team={{ id: l.teamId, name: l.team }} title={l.team} className="text-headline text-ink" />
                        {l.forfeitRisk && <Badge tone="red">Forfeit risk</Badge>}
                      </span>
                      <span className="mt-0.5 block truncate text-footnote text-muted">
                        {[l.out.length ? `${l.out.length} out` : null, l.bye.length ? `${l.bye.length} on bye` : null].filter(Boolean).join(" · ") || "Lineup notes"}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={cn("numeral block text-headline", l.empty ? "text-loss" : "text-ink")}>{l.empty}</span>
                      <span className="block text-footnote text-muted">empty</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={cn("numeral block text-headline", l.forfeitRisk ? "text-loss" : "text-ink")}>{l.playing}</span>
                      <span className="block text-footnote text-muted">playing</span>
                    </span>
                    <ChevronDown size={16} className="shrink-0 text-faint transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="space-y-1.5 rounded-tile bg-sunken px-4 py-3 text-footnote">
                    <p>
                      <span className="eyebrow mr-1.5">Out</span>
                      {l.out.join(", ") || <span className="text-muted">None</span>}
                    </p>
                    <p>
                      <span className="eyebrow mr-1.5">Bye</span>
                      {l.bye.join(", ") || <span className="text-muted">None</span>}
                    </p>
                    <Link href={`/teams/${l.teamId}`} className="link inline-flex min-h-11 items-center">
                      Team Page
                    </Link>
                  </div>
                </details>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Team</th>
                  <th className="num">Empty</th>
                  <th className="num" title="Starters expected to play">
                    Playing
                  </th>
                  <th>Injured starters</th>
                  <th>Bye-week starters</th>
                </tr>
              </thead>
              <tbody>
                {d.lineupAlerts.map((l) => (
                  <tr key={l.teamId}>
                    <td className="whitespace-nowrap font-semibold">
                      <Link href={`/teams/${l.teamId}`} className="hover:underline">
                        <TeamName team={{ id: l.teamId, name: l.team }} wrap />
                      </Link>
                      {l.forfeitRisk && (
                        <Badge tone="red" className="ml-1.5">
                          Forfeit risk
                        </Badge>
                      )}
                    </td>
                    <td className={cn("num", l.empty && "font-bold text-loss")}>{l.empty}</td>
                    <td className={cn("num", l.forfeitRisk && "font-bold text-loss")}>{l.playing}</td>
                    <td className="text-footnote">{l.out.join(", ") || <span className="text-muted">—</span>}</td>
                    <td className="text-footnote">{l.bye.join(", ") || <span className="text-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="py-4 text-callout text-muted">Every lineup is full and healthy.</p>
      )}
    </Panel>
  ) : null;

  const deadlinesPanel = (
    <Panel variant="bar" title="Deadlines" info={<p>Dates and special weeks from the league settings. A week shown in red is this week.</p>}>
      {deadlines.length ? (
        <ShowMore as="ul" initial={4} className="divide-y divide-line">
          {deadlines.map((x) => (
            <li key={x.key}>
              <Link href={x.href} className="flex min-h-14 items-center gap-3 py-2 transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken">
                <CalendarClock size={18} className={cn("shrink-0", x.passed ? "text-faint" : "text-accent")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-headline text-ink">{x.label}</span>
                  {x.detail && <span className="block truncate text-footnote text-muted">{x.detail}</span>}
                </span>
                <span className={cn("numeral shrink-0 text-footnote font-semibold", x.passed ? "text-muted line-through" : x.week === week ? "text-loss" : "text-ink")}>
                  {x.unset ? "Not set" : x.week !== null ? (x.week === week ? `This week` : `Week ${x.week}`) : fmtDateTime(x.at, tz, { dateOnly: true })}
                </span>
              </Link>
            </li>
          ))}
        </ShowMore>
      ) : (
        <Note>
          No dates set.{" "}
          <Link href="/commissioner/settings" className="link">
            Add them in Settings
          </Link>
        </Note>
      )}
    </Panel>
  );

  const activity = (
    <Panel
      variant="bar"
      title="Recent Actions"
      actions={<Badge variant="status" tone={settings.commissioner.auditLogVisibleToLeague ? "accent" : "faint"}>{settings.commissioner.auditLogVisibleToLeague ? "Public" : "Private"}</Badge>}
      info={
        <p>
          Every commissioner override is logged.{" "}
          {settings.commissioner.auditLogVisibleToLeague
            ? "Public: members can see this log, and recent actions also appear in the rulebook."
            : "Private: only commissioners can see this log."}{" "}
          The five newest are here; the full log is on System.
        </p>
      }
    >
      {d.audit.length ? (
        <ul className="divide-y divide-line">
          {d.audit.slice(0, 5).map((a) => (
            <li key={a.id} className="flex min-h-14 items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-headline text-ink">{auditLabel(a.action)}</span>
                <span className="block truncate text-footnote text-muted">
                  {a.actor ?? "System"}
                  {auditDetail(a.details, { jobTitle }) ? ` · ${auditDetail(a.details, { jobTitle })}` : ""}
                </span>
              </span>
              <span className="numeral shrink-0 text-footnote text-muted" title={fmtDateTime(a.createdAt, tz)}>
                {timeAgo(a.createdAt, tz)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-callout text-muted">No commissioner actions yet.</p>
      )}
      <SeeAll href="/commissioner/system#audit">Full Action Log</SeeAll>
    </Panel>
  );

  return (
    <div>
      <PageHeader title={PAGE.title} kicker={`${league.name} · ${phase}`} nav={<CommishNav active="/commissioner" />} />

      {/* phones: one column in priority order; lg: main column + rail */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-3 lg:items-start lg:gap-8">
        <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-6">
          <div className="order-1">{attention}</div>
          {lineups && <div className="order-3">{lineups}</div>}
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <div className="order-2">{quick}</div>
          <div className="order-4">{deadlinesPanel}</div>
          <div className="order-5">{activity}</div>
        </div>
      </div>
    </div>
  );
}
