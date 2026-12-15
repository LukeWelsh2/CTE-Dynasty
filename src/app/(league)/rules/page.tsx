// /rules (Rules) — the league's rules in two layers (I-097). Main question: "What are our rules?" The page name under
// the settings version (the kicker); then At a Glance (the four money numbers) and the Starting Lineup; a one-line
// "From the Commissioner ›" pointer when the commissioner has left a message (the message itself lives in League Notes
// on the League hub); then the Full Rulebook: every chapter as a collapsed row (a URL hash like /rules#scoring or
// /rules#prizes opens its chapter) with plain prose, the key tables and every raw setting one more tap away, the League
// Constitution, the money ledger and the settings change log. Chapter metas show only what At a Glance does not.
// A reading-width page (PageFrame).
import Link from "next/link";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { lastFantasyWeek } from "@/lib/league-week";
import { expandSlots } from "@/lib/settings/schema";
import { TEAM_MANAGER_SELECT, managerFirstName } from "@/lib/manager-label";
import { ButtonCard, ButtonStack, PageFrame, PageHeader, PosBadge, SectionHeader, TeamName } from "@/components/ui/core";
import { SlotPill, slotKey } from "@/components/ui/fantasy";
import { Icon } from "@/components/ui/icons";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { KeyTiles } from "@/components/community/bits";
import { DetailsHashOpener } from "@/components/community/details-hash";
import { STAT_CATALOG, STAT_GROUPS } from "@/lib/settings/stat-catalog";
import { SECTION_LABELS, labelForPath, type FormatLookups, type SettingsSection } from "@/lib/commissioner/settings-meta";
import { COMBO_STATS } from "@/lib/commissioner/settings-validate";
import {
  basicsProse,
  capProse,
  contractProse,
  draftProse,
  keeperProse,
  lineupProse,
  matchupProse,
  nicheProse,
  playoffProse,
  rosterProse,
  scoringProse,
  tradeProse,
  waiverProse,
  type RulebookContext,
} from "@/lib/commissioner/rulebook";
import { auditLabel } from "@/lib/commissioner/dashboard";
import { fmtDateTime, hourLabel } from "@/lib/commissioner/time";
import { loadLedger } from "@/lib/commissioner/ledger-data";
import { LedgerTable } from "@/components/commissioner/ledger-table";
import { slotWord } from "@/lib/ui/words";
import { AllSettings, Chapter, ChapterLabel, Prose, presetLabel, ruleWords, scoringSummary, weekdays } from "./_components/rule-bits";

const PAGE = PAGE_TITLES["/rules"];
export const metadata = { title: PAGE.title };

const sectionNames = (keys: string[]) => keys.map((k) => (SECTION_LABELS[k as SettingsSection] ?? k).toLowerCase()).join(", ");
const money = (n: number) => `$${n.toLocaleString()}`;
/** a position as the site writes it (DST → DEF, I-037); positions otherwise stay as stored */
const dst = (p: string) => slotWord(p);

type ChangeEntry = { path?: string };

export default async function RulesPage() {
  const ctx = await getLeagueContext();
  const { league, settings: s, season, isCommish } = ctx;
  const tz = s.general.timezone;
  const [teams, history, audit, undroppable, ledger, deadlineGame, openProposals] = await Promise.all([
    db.team.findMany({ where: { leagueId: league.id }, orderBy: { name: "asc" }, select: { id: true, name: true, ...TEAM_MANAGER_SELECT } }),
    db.leagueSettingsHistory.findMany({
      where: { leagueId: league.id },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { id: true, createdAt: true, version: true, changedById: true, note: true, changes: true },
    }),
    s.commissioner.auditLogVisibleToLeague
      ? db.auditLog.findMany({ where: { leagueId: league.id }, orderBy: { createdAt: "desc" }, take: 12, include: { actor: { select: { name: true } } } })
      : Promise.resolve([]),
    s.waivers.undroppablePlayerIds.length ? db.player.findMany({ where: { id: { in: s.waivers.undroppablePlayerIds } }, select: { id: true, fullName: true, position: true } }) : Promise.resolve([]),
    loadLedger(league.id, season, s),
    s.trades.enabled && s.trades.deadlineWeek
      ? db.nflGame.findFirst({ where: { season, week: s.trades.deadlineWeek, seasonType: "REG" }, orderBy: { startTime: "desc" }, select: { startTime: true } })
      : Promise.resolve(null),
    db.ruleProposal.count({ where: { leagueId: league.id, status: { in: ["OPEN", "VOTING"] } } }),
  ]);
  const latest = history[0] ?? null;
  const editorIds = [...new Set(history.map((h) => h.changedById).filter((x): x is string => !!x))];
  const editors = editorIds.length ? await db.user.findMany({ where: { id: { in: editorIds } }, select: { id: true, name: true } }) : [];
  const editorName = new Map(editors.map((u) => [u.id, u.name]));
  const latestBy = latest?.changedById ? (editorName.get(latest.changedById) ?? null) : null;

  const rc: RulebookContext = { teamNames: new Map(teams.map((t) => [t.id, t.name])), teamCount: teams.length || s.general.teamCount, season };
  const lk: FormatLookups = { teams: rc.teamNames, players: new Map(undroppable.map((p) => [p.id, `${p.fullName} (${p.position})`])), tz };
  // the settings tables name each team the kit way, "Avery - Gridiron Gang" (TeamMentions, §4.4)
  const teamRefs = teams.map((t) => ({ id: t.id, name: t.name, manager: managerFirstName(t) }));
  const RuleTeam = ({ id }: { id: string }) => {
    const name = rc.teamNames.get(id);
    return name ? <TeamName team={{ id, name }} wrap /> : <>?</>;
  };
  const slots = expandSlots(s);
  const starters = slots.length;
  const statGroups = STAT_GROUPS.filter((g) => g !== "IDP" || s.roster.idpEnabled);
  const overridesFor = (key: string) => Object.entries(s.scoring.positionOverrides).filter(([, m]) => key in m).map(([pos, m]) => ({ pos, v: m[key] }));
  const statLabel = (k: string) => STAT_CATALOG.find((x) => x.key === k)?.label ?? COMBO_STATS.find((x) => x.key === k)?.label ?? k;
  const missRanges = [...(s.scoring.missedFieldGoalsByDistance ?? [])].sort((a, b) => a.min - b.min);
  const constitution = s.general.constitution.trim() ? s.general.constitution.trim().split(/\n\s*\n/) : [];
  const customRules = s.niche.custom.filter((r) => r.enabled);
  const retiredRules = s.niche.custom.filter((r) => !r.enabled);
  const paidCount = s.general.duesPaidTeamIds.filter((id) => rc.teamNames.has(id)).length;
  const niche = nicheProse(s);
  const scaleRounds = Object.keys(s.contracts.rookieScale).map(Number).filter((r) => r <= s.draft.rookie.rounds).sort((a, b) => a - b);
  const scalePicks = Math.max(0, ...scaleRounds.map((r) => s.contracts.rookieScale[String(r)].length));

  const presetShort = presetLabel(s);
  const lastReg = s.general.firstWeek + s.general.regularSeasonWeeks - 1;
  const lastWeek = lastFantasyWeek(s);
  const leagueType = s.general.leagueType === "DYNASTY" ? "Dynasty" : s.general.leagueType === "KEEPER" ? "Keeper" : "Redraft";
  const updated = latest ? fmtDateTime(latest.createdAt, tz, { withYear: true, dateOnly: true }) : null;
  const capOn = s.salaryCap.enabled;
  const fab = s.waivers.type === "FAB";
  const dues = s.general.leagueDues;

  // ── lineup words for screen readers: "11 starters: QB, 2 RB, 3 WR, …"
  const slotCount = new Map<string, number>();
  for (const sl of slots) slotCount.set(sl.key, (slotCount.get(sl.key) ?? 0) + 1);
  // the pills show the short codes (SlotPill); the words come from slotWord (I-037)
  const pillCode = (key: string) => slotKey(key);
  const lineupWords = [...slotCount]
    .map(([k, n]) => {
      const w = slotWord(k) !== k ? slotWord(k) : pillCode(k);
      return n > 1 ? `${n} ${w}` : w;
    })
    .join(", ");

  // ── calendar
  const deadlinePassed = !!deadlineGame && deadlineGame.startTime.getTime() < Date.now();
  const deadlineDay = deadlineGame ? new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(deadlineGame.startTime) : null;
  // chapter metas: only what At a Glance doesn't show (I-097)
  const waiverRuns = s.waivers.type === "FREE_FOR_ALL" ? "First come, first served" : s.waivers.processDays.length ? `${weekdays(s.waivers.processDays)} ${hourLabel(s.waivers.processHour)}` : "No waiver runs";

  // ── the ⓘ behind At a Glance: the rule behind each number
  const glanceInfo = [
    capOn
      ? `The salary cap is a ${s.salaryCap.capType === "HARD" ? "hard" : "soft"} cap of ${money(s.salaryCap.cap)}${s.salaryCap.floor ? `; every team must stay at or above the ${money(s.salaryCap.floor)} floor` : ""}.`
      : "This league has no salary cap.",
    fab ? `Each team gets ${money(s.waivers.faabBudget)} of waiver budget a season for blind waiver bids.` : s.waivers.type === "PRIORITY" ? "Waivers go by priority order, so there is no waiver budget." : "Free agents are first come, first served, so there is no waiver budget.",
    dues > 0 ? `Dues are ${money(dues)} per team.` : "This is a free league.",
  ].join(" ");

  return (
    <PageFrame width="reading">
      <DetailsHashOpener />
      <PageHeader title={PAGE.title} kicker={`Version ${league.settingsVersion}${updated ? ` · Updated ${updated}` : " · Original Settings"}`} />

      <section className="mb-6" aria-labelledby="rules-glance">
        <SectionHeader id="rules-glance" title="At a Glance" info={glanceInfo} infoTitle="About These Numbers" />
        <KeyTiles
          items={[
            { label: "Salary Cap", value: capOn ? money(s.salaryCap.cap) : "Off", title: capOn ? `${s.salaryCap.capType === "HARD" ? "Hard" : "Soft"} cap` : "No salary cap" },
            { label: "Cap Floor", value: capOn && s.salaryCap.floor ? money(s.salaryCap.floor) : "None" },
            { label: "Waiver Budget", value: fab ? money(s.waivers.faabBudget) : "None", title: fab ? "Per team, per season" : s.waivers.type === "PRIORITY" ? "Waivers go by priority" : "First come, first served" },
            { label: "Dues", value: dues > 0 ? money(dues) : "Free" },
          ]}
        />
      </section>

      <section className="mb-6" aria-labelledby="rules-lineup">
        <SectionHeader id="rules-lineup" title="Starting Lineup" />
        <div role="img" aria-label={`${starters} starters: ${lineupWords}`} className="mb-3 flex flex-wrap gap-2">
          {slots.map((sl) => (
            <SlotPill key={`${sl.key}-${sl.index}`} slot={sl.key} label={pillCode(sl.key)} />
          ))}
        </div>
        <KeyTiles
          items={[
            { label: "Starters", value: starters },
            { label: "Bench", value: s.roster.benchSize },
            { label: "IR", value: s.roster.irSlots, title: "Injured reserve" },
            { label: "Taxi", value: s.roster.taxiSlots },
          ]}
        />
      </section>

      {/* the commissioner's message lives in League Notes on the hub: here a one-line pointer (I-097) */}
      {s.general.commissionerMessage && (
        <div className="mb-6 border-y border-line">
          <Link
            href="/league#notes"
            className="-mx-4 flex min-h-12 items-center gap-3 px-4 text-callout font-bold text-ink transition-colors duration-press active:bg-pressed active:duration-0 [@media(hover:hover)]:hover:bg-sunken"
          >
            <Icon name="chatBubble" size={20} className="shrink-0 text-muted" />
            <span className="min-w-0 flex-1 truncate">From the Commissioner</span>
            <Icon name="chevronRight" size={13} className="shrink-0 text-faint" />
          </Link>
        </div>
      )}

      <section aria-labelledby="rules-book" className="mb-6">
        <SectionHeader id="rules-book" title="Full Rulebook" sub="Tap a chapter to read it" />
        <div className="border-b border-line">
          {constitution.length > 0 && (
            <Chapter id="constitution" title="League Constitution" meta={`${constitution.length} ${constitution.length === 1 ? "part" : "parts"}`}>
              <div className="max-w-[70ch] space-y-2 text-body text-article">
                {constitution.map((p, i) => (
                  <p key={i} className="whitespace-pre-line">
                    {p}
                  </p>
                ))}
              </div>
            </Chapter>
          )}

          <Chapter id="basics" title="League Basics" meta={`${leagueType} · ${rc.teamCount} teams`}>
            <Prose lines={basicsProse(s, rc)} />
            <AllSettings section="general" value={s.general} lk={lk} teams={teamRefs} only={["identity", "season", "divisions", "managers"]} />
          </Chapter>

          <Chapter id="rosters" title="Rosters and Lineups" meta={`${s.roster.maxActiveRoster}-player roster`}>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <ChapterLabel>Starting Lineup ({starters})</ChapterLabel>
                <table className="tbl tbl-compact">
                  <thead>
                    <tr>
                      <th>Slot</th>
                      <th className="num">Starters</th>
                      <th>Eligible</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.roster.slots.map((sl) => (
                      <tr key={sl.key}>
                        <td>
                          <PosBadge pos={sl.eligible.length === 1 ? sl.eligible[0] : sl.key === "SFLEX" ? "SFLEX" : "FLEX"} className="mr-1.5" />
                          <span className="font-bold">{slotWord(sl.label) || slotWord(sl.key)}</span>
                        </td>
                        <td className="num">{sl.count}</td>
                        <td className="text-footnote text-muted">{sl.eligible.map(dst).join(", ")}</td>
                      </tr>
                    ))}
                    <tr>
                      <td className="font-bold">Bench</td>
                      <td className="num">{s.roster.benchSize}</td>
                      <td className="text-footnote text-muted">Any position</td>
                    </tr>
                    <tr>
                      <td className="font-bold">IR / Taxi</td>
                      <td className="num">
                        {s.roster.irSlots} / {s.roster.taxiSlots}
                      </td>
                      <td className="text-footnote text-muted">Extra spots</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div>
                <ChapterLabel>Roster Limits by Position</ChapterLabel>
                {Object.keys(s.roster.positionLimits).length ? (
                  <table className="tbl tbl-compact">
                    <thead>
                      <tr>
                        <th>Position</th>
                        <th className="num">Min</th>
                        <th className="num">Max</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(s.roster.positionLimits).map(([p, l]) => (
                        <tr key={p}>
                          <td className="font-bold">{dst(p)}</td>
                          <td className="num">{l.min}</td>
                          <td className="num">{l.max ?? "No limit"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-callout text-muted">No position limits.</p>
                )}
              </div>
            </div>
            <Prose className="mt-4" lines={[...rosterProse(s), ...lineupProse(s)]} />
            <AllSettings section="roster" value={s.roster} lk={lk} teams={teamRefs} />
            <AllSettings section="lineup" value={s.lineup} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="scoring" title="Scoring" meta={presetShort}>
            {/* the one-line sum-up that used to sit in the Scoring bar above the rulebook */}
            <p className="mb-2 max-w-[70ch] text-callout font-bold text-ink [text-wrap:pretty]">{scoringSummary(s)}</p>
            <Prose lines={scoringProse(s)} />
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {statGroups.map((g) => {
                const rows = STAT_CATALOG.filter((st) => st.group === g && st.key !== "pts_allow" && st.key !== "yds_allow" && ((s.scoring.rules[st.key] ?? 0) !== 0 || overridesFor(st.key).length));
                if (!rows.length) return null;
                return (
                  <div key={g}>
                    <ChapterLabel>{g}</ChapterLabel>
                    <table className="tbl tbl-compact">
                      <thead>
                        <tr>
                          <th>Stat</th>
                          <th className="num">Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((st) => {
                          const ov = overridesFor(st.key);
                          const per = s.scoring.rules[st.key] ?? 0;
                          const yardish = /_yd$|yds/.test(st.key) && Math.abs(per) > 0 && Math.abs(per) < 1;
                          return (
                            <tr key={st.key}>
                              <td>
                                {st.label}
                                {g === "Kicking" && st.key === "fgm" && s.scoring.useFieldGoalDistance && <span className="ml-1 text-footnote text-muted">(no distance recorded)</span>}
                                {g === "Kicking" && st.key.startsWith("fgmiss") && missRanges.length > 0 && <span className="ml-1 text-footnote text-muted">(no exact distance)</span>}
                                {ov.length > 0 && (
                                  <span className="ml-1.5 inline-flex flex-wrap gap-1">
                                    {ov.map((o) => (
                                      <span key={o.pos} className="rounded-sm bg-sunken px-1 text-footnote font-bold text-accent">
                                        {dst(o.pos)} {o.v}
                                      </span>
                                    ))}
                                  </span>
                                )}
                              </td>
                              <td className="num whitespace-nowrap font-bold">
                                {per > 0 ? "+" : ""}
                                {per}
                                {yardish && <span className="ml-1 text-footnote font-normal text-muted">(1 per {Math.round(1 / Math.abs(per))})</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-footnote text-muted">Stats not listed score 0. Blue tags are position-specific values that replace the base value.</p>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {s.scoring.bonuses.length > 0 && (
                <div>
                  <ChapterLabel>Milestone Bonuses</ChapterLabel>
                  <table className="tbl tbl-compact">
                    <thead>
                      <tr>
                        <th>Bonus</th>
                        <th>When</th>
                        <th className="num">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.scoring.bonuses.map((b) => (
                        <tr key={b.id}>
                          <td>
                            {b.label}
                            {b.positions && b.positions.length > 0 && <span className="ml-1 text-footnote text-muted">({b.positions.map(dst).join(", ")})</span>}
                          </td>
                          <td className="text-footnote text-muted">
                            {statLabel(b.stat)} ≥ {b.threshold}
                            {b.repeatEvery ? `, again every ${b.repeatEvery}` : ""}
                          </td>
                          <td className="num font-bold">+{b.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {s.scoring.useFieldGoalDistance && (
                <div>
                  <ChapterLabel>Field Goals by Distance</ChapterLabel>
                  <table className="tbl tbl-compact">
                    <thead>
                      <tr>
                        <th>Distance</th>
                        <th className="num">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...s.scoring.fieldGoalsByDistance]
                        .sort((a, b) => a.min - b.min)
                        .map((r) => (
                          <tr key={`${r.min}-${r.max}`}>
                            <td>{r.max >= 99 ? `${r.min}+ yards` : `${r.min}–${r.max} yards`}</td>
                            <td className="num font-bold">{r.points}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
              {missRanges.length > 0 && (
                <div>
                  <ChapterLabel>Missed Field Goals by Distance</ChapterLabel>
                  <table className="tbl tbl-compact">
                    <thead>
                      <tr>
                        <th>Distance</th>
                        <th className="num">Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {missRanges.map((r) => (
                        <tr key={`${r.min}-${r.max}`}>
                          <td>{r.min === r.max ? `${r.min} yards` : `${r.min}–${r.max} yards`}</td>
                          <td className="num font-bold">{r.points > 0 ? `+${r.points}` : r.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-1 text-footnote text-muted">Exact kick distance from the NFL play-by-play; other distances score 0.</p>
                </div>
              )}
              {(
                [
                  ["Team Defense: Points Allowed", s.scoring.pointsAllowedTiers, 999],
                  ["Team Defense: Yards Allowed", s.scoring.yardsAllowedTiers, 9999],
                ] as const
              ).map(([title, tiers, top]) => {
                const sorted = [...tiers].sort((a, b) => a.max - b.max);
                if (!sorted.length) return null;
                return (
                  <div key={title}>
                    <ChapterLabel>{title}</ChapterLabel>
                    <table className="tbl tbl-compact">
                      <thead>
                        <tr>
                          <th>Allowed</th>
                          <th className="num">Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sorted.map((t, i) => {
                          const lo = i === 0 ? 0 : sorted[i - 1].max + 1;
                          return (
                            <tr key={t.max}>
                              <td>{t.max >= top ? `${lo}+` : lo === t.max ? `${lo}` : `${lo}–${t.max}`}</td>
                              <td className="num font-bold">{t.points > 0 ? `+${t.points}` : t.points}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </Chapter>

          <Chapter id="matchups" title="Matchups and Standings" meta={`Weeks ${s.general.firstWeek}–${lastReg}`}>
            <Prose lines={matchupProse(s, rc)} />
            {s.matchups.rivalries.length > 0 && (
              <p className="mt-2 text-callout">
                <span className="font-bold">Rivalries:</span>{" "}
                {s.matchups.rivalries.map(([a, b], i) => (
                  <span key={`${a}-${b}-${i}`}>
                    {i ? " · " : ""}
                    <RuleTeam id={a} /> vs <RuleTeam id={b} />
                  </span>
                ))}
              </p>
            )}
            <AllSettings section="matchups" value={s.matchups} lk={lk} teams={teamRefs} />
            <AllSettings section="standings" value={s.standings} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="playoffs" title="Playoffs" meta={s.playoffs.teams ? `${s.playoffs.teams} teams` : "None"}>
            <Prose lines={playoffProse(s, rc)} />
            <p className="mt-2 text-footnote text-muted">Fantasy season ends in Week {lastWeek}.</p>
            <AllSettings section="playoffs" value={s.playoffs} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="cap" title="Salary Cap and Dead Money" meta={capOn ? (s.salaryCap.capType === "HARD" ? "Hard cap" : "Soft cap") : "Off"}>
            <Prose lines={capProse(s)} />
            <AllSettings section="salaryCap" value={s.salaryCap} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="contracts" title="Contracts and Rookie Scale" meta={s.contracts.enabled ? `${s.contracts.minYears}–${s.contracts.maxYears} years` : "Off"}>
            <Prose lines={contractProse(s)} />
            {scaleRounds.length > 0 && (
              <div className="mt-3">
                <ChapterLabel>Rookie Salary Scale</ChapterLabel>
                <div className="overflow-x-auto">
                  <table className="tbl tbl-compact">
                    <thead>
                      <tr>
                        <th className="tbl-sticky">Round</th>
                        {Array.from({ length: scalePicks }, (_, i) => (
                          <th key={i} className="num">
                            .{String(i + 1).padStart(2, "0")}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {scaleRounds.map((r) => (
                        <tr key={r}>
                          <td className="tbl-sticky font-bold">Rd {r}</td>
                          {Array.from({ length: scalePicks }, (_, i) => (
                            <td key={i} className="num">
                              {s.contracts.rookieScale[String(r)][i] !== undefined ? `$${s.contracts.rookieScale[String(r)][i]}` : `$${s.salaryCap.minSalary}`}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <AllSettings section="contracts" value={s.contracts} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="keepers" title="Keepers">
            <Prose lines={keeperProse(s)} />
            {(s.keepers.windowOpens || s.keepers.deadline) && (
              <p className="mt-2 text-callout">
                {s.keepers.windowOpens && <>Window opens {fmtDateTime(s.keepers.windowOpens, tz, { withYear: true })}. </>}
                {s.keepers.deadline && <>Deadline {fmtDateTime(s.keepers.deadline, tz, { withYear: true })}.</>}
              </p>
            )}
            <AllSettings section="keepers" value={s.keepers} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="waivers" title="Waivers and Free Agency" meta={waiverRuns}>
            <Prose lines={waiverProse(s)} />
            {undroppable.length > 0 && (
              <p className="mt-2 text-callout">
                <span className="font-bold">Undroppable:</span> {undroppable.map((p) => p.fullName).join(", ")}
              </p>
            )}
            <AllSettings section="waivers" value={s.waivers} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="trades" title="Trades and Pick Trading" meta={s.trades.enabled ? (s.trades.deadlineWeek ? `Deadline Week ${s.trades.deadlineWeek}` : "No deadline") : "Off"}>
            <Prose lines={tradeProse(s)} />
            {deadlineDay && (
              <p className="mt-2 text-callout text-muted">
                Week {s.trades.deadlineWeek}&apos;s last game: {deadlineDay}
                {deadlinePassed ? " · the deadline has passed" : ""}.
              </p>
            )}
            <AllSettings section="trades" value={s.trades} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="draft" title="Rookie Draft and Auction">
            <Prose lines={draftProse(s)} />
            {s.draft.rookie.orderMethod === "LOTTERY" && s.draft.rookie.lottery.odds.length > 0 && (
              <div className="mt-3 max-w-sm">
                <ChapterLabel>Lottery Odds for the First Pick</ChapterLabel>
                <table className="tbl tbl-compact">
                  <thead>
                    <tr>
                      <th>Pre-lottery slot</th>
                      <th className="num">Odds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.draft.rookie.lottery.odds.map((o, i) => (
                      <tr key={i}>
                        <td>{i === 0 ? "Worst record" : `#${i + 1}`}</td>
                        <td className="num font-bold">{o}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(s.draft.rookie.scheduledFor || s.draft.auction.scheduledFor) && (
              <p className="mt-2 text-callout">
                {s.draft.rookie.scheduledFor && <>Rookie draft: {fmtDateTime(s.draft.rookie.scheduledFor, tz, { withYear: true })}. </>}
                {s.draft.auction.scheduledFor && <>Salary auction: {fmtDateTime(s.draft.auction.scheduledFor, tz, { withYear: true })}.</>}
              </p>
            )}
            <AllSettings section="draft" value={s.draft} lk={lk} teams={teamRefs} />
          </Chapter>

          <Chapter id="fun" title="Fun and Custom Rules" meta={customRules.length ? `${customRules.length} custom` : undefined}>
            {niche.length > 0 ? <Prose lines={niche} /> : <p className="text-callout text-muted">No side games or special weeks this season.</p>}
            {s.niche.rivalryTrophies.length > 0 && (
              <p className="mt-2 text-callout">
                <span className="font-bold">Rivalry trophies:</span>{" "}
                {s.niche.rivalryTrophies.map((t, i) => (
                  <span key={`${t.name}-${i}`}>
                    {i ? " · " : ""}
                    {t.name} (<RuleTeam id={t.teamA} /> vs <RuleTeam id={t.teamB} />)
                  </span>
                ))}
              </p>
            )}
            <ChapterLabel className="mt-4">League Rules</ChapterLabel>
            {customRules.length ? (
              <ol className="[&>li+li]:border-t [&>li+li]:border-line">
                {customRules.map((r, i) => (
                  <li key={r.id} className="py-2.5">
                    <div className="text-headline text-ink">
                      {i + 1}. {r.title}
                      {r.since ? <span className="ml-2 text-footnote font-normal text-muted">Since {r.since}</span> : null}
                    </div>
                    <p className="mt-0.5 max-w-[70ch] whitespace-pre-line text-callout text-muted">{ruleWords(r.description)}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-callout text-muted">No custom rules yet.</p>
            )}
            {retiredRules.length > 0 && <p className="mt-2 text-footnote text-muted">Retired rules: {retiredRules.map((r) => r.title).join(", ")}.</p>}
            <AllSettings section="niche" value={s.niche} lk={lk} teams={teamRefs} />
          </Chapter>

          {/* the hub's "Prizes ›" opens this chapter (/rules#prizes) */}
          <Chapter id="prizes" title="Dues and Prizes" meta={dues > 0 ? `${money(dues * rc.teamCount)} pot` : s.general.payouts.length ? `${s.general.payouts.length} ${s.general.payouts.length === 1 ? "prize" : "prizes"}` : undefined}>
            {dues > 0 ? (
              <p className="max-w-[70ch] text-body text-article">
                Dues are <b>{money(dues)}</b> per team{s.general.duesDueDate ? `, due ${fmtDateTime(s.general.duesDueDate, tz, { withYear: true, dateOnly: true })}` : ""} ({paidCount} of {rc.teamCount} paid). The pot is{" "}
                {money(dues * rc.teamCount)}.
              </p>
            ) : (
              <p className="text-body text-article">This is a free league.</p>
            )}
            {!s.general.payouts.length && !s.niche.weeklyHighScorePrize && <p className="mt-2 text-callout text-muted">No payouts set.</p>}
            {s.general.payouts.length > 0 && (
              <table className="tbl tbl-compact mt-3 max-w-md">
                <thead>
                  <tr>
                    <th>Place or award</th>
                    <th className="num">Payout</th>
                  </tr>
                </thead>
                <tbody>
                  {s.general.payouts.map((p, i) => (
                    <tr key={i}>
                      <td>{p.place}</td>
                      <td className="num font-bold">{p.amount ? money(p.amount) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(s.niche.weeklyHighScorePrize > 0 || s.waivers.addDropFee > 0 || s.niche.emptyStarterFine > 0) && (
              <p className="mt-2 text-callout text-muted">
                {s.niche.weeklyHighScorePrize > 0 && `The week's top score wins ${money(s.niche.weeklyHighScorePrize)}. `}
                {s.waivers.addDropFee > 0 && `Each add or won waiver claim costs ${money(s.waivers.addDropFee)}. `}
                {s.niche.emptyStarterFine > 0 && `Each empty starting slot in a completed game costs a ${money(s.niche.emptyStarterFine)} fine. `}
                {(s.waivers.addDropFee > 0 || s.niche.emptyStarterFine > 0) && "Fines and fees are collected with dues."}
              </p>
            )}
            {ledger.active && (
              <a href="#ledger" className="mt-2 flex min-h-11 items-center text-callout font-bold text-accent">
                Who Owes What
              </a>
            )}
          </Chapter>

          {ledger.active && (
            <Chapter id="ledger" title="Money Ledger" meta={dues > 0 ? `${paidCount} of ${rc.teamCount} paid` : undefined}>
              <p className="mb-2 text-callout text-muted">Dues, fines, fees and prize money for every team this season.</p>
              <div className="-mx-4 md:mx-0">
                <LedgerTable ledger={ledger} settings={s} topRule />
              </div>
            </Chapter>
          )}

          <Chapter id="commissioner" title="Commissioner">
            <Prose
              lines={[
                `The commissioner ${s.commissioner.canEditLineups ? "can set lineups for any team" : "does not edit lineups"}${s.commissioner.canEditPastScores ? " and may correct scores for past weeks" : ""}. ${s.commissioner.coCommissionerFullPowers ? "Co-commissioners have full powers." : "Co-commissioners can't change league settings."}${s.commissioner.ownTeamActionsRequireCoCommish ? " Commissioner overrides on the commissioner's own team must be made by a co-commissioner." : ""}`,
                ...(s.commissioner.sectionsRequiringVote.length
                  ? [`In-season changes to ${sectionNames(s.commissioner.sectionsRequiringVote)} settings need a league vote: ${s.commissioner.voteThresholdPercent}% of managers must vote yes.`]
                  : []),
                ...(s.commissioner.lockedSectionsInSeason.length ? [`These settings are locked during the season: ${sectionNames(s.commissioner.lockedSectionsInSeason)}.`] : []),
                "Every commissioner action is logged, and every settings change is saved as a new version.",
              ]}
            />
            <AllSettings section="commissioner" value={s.commissioner} lk={lk} teams={teamRefs} />
            <AllSettings section="notifications" value={s.notifications} lk={lk} teams={teamRefs} />
            {s.commissioner.auditLogVisibleToLeague && (
              <div className="mt-4">
                <ChapterLabel>Recent Commissioner Actions</ChapterLabel>
                {audit.length ? (
                  <ul className="[&>li+li]:border-t [&>li+li]:border-line">
                    {audit.map((a) => (
                      <li key={a.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 py-1.5 text-callout">
                        <span>
                          <span className="font-medium text-ink">{ruleWords(auditLabel(a.action))}</span> <span className="text-footnote text-muted">· {a.actor?.name ?? "System"}</span>
                        </span>
                        <span className="text-footnote text-muted">{fmtDateTime(a.createdAt, tz, { dateOnly: true })}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-callout text-muted">No commissioner actions yet.</p>
                )}
              </div>
            )}
            <p className="mt-3 text-footnote text-muted">
              {latest ? `Last updated ${updated}${latestBy ? ` by ${latestBy}` : ""} · version ${league.settingsVersion}` : `Original league settings · version ${league.settingsVersion}`}
              {latest?.note ? ` · “${latest.note}”` : ""}
            </p>
          </Chapter>

          <Chapter id="changes" title="Change Log" meta={history.length ? `Version ${league.settingsVersion}` : "No changes"}>
            {history.length ? (
              <ol className="[&>li+li]:border-t [&>li+li]:border-line">
                {history.map((h) => {
                  const changes = (Array.isArray(h.changes) ? (h.changes as ChangeEntry[]) : []).map((c) => (c && typeof c.path === "string" ? ruleWords(labelForPath(c.path)) : null)).filter((x): x is string => !!x);
                  const shown = [...new Set(changes)];
                  return (
                    <li key={h.id} className="py-2.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-headline text-ink">Version {h.version}</span>
                        <span className="shrink-0 text-footnote text-muted">{fmtDateTime(h.createdAt, tz, { withYear: true, dateOnly: true })}</span>
                      </div>
                      <p className="text-footnote text-muted">
                        {h.changedById ? `By ${editorName.get(h.changedById) ?? "a former manager"}` : "By the system"}
                        {h.note ? ` · “${h.note}”` : ""}
                      </p>
                      {shown.length > 0 && (
                        <p className="mt-0.5 text-callout text-ink [text-wrap:pretty]">
                          {shown.slice(0, 4).join(" · ")}
                          {shown.length > 4 ? ` · and ${shown.length - 4} more` : ""}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-callout text-muted">These are the original league settings.</p>
            )}
          </Chapter>
        </div>
      </section>

      <ButtonStack label="Rule tools" className="mb-2">
        <ButtonCard
          href="/rules/suggestions"
          icon={<Icon name="chatBubble" />}
          title="Rule Suggestions"
          subtitle={openProposals ? `${openProposals} open · propose a change and the league votes` : "Propose a change and the league votes"}
        />
        {isCommish && <ButtonCard href="/commissioner/settings" title="Edit Rules" subtitle="League settings, for the commissioner" />}
      </ButtonStack>
    </PageFrame>
  );
}
