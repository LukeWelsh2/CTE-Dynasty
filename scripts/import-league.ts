// Import a whole league from a league bundle (format "cte-league-bundle" v1, built from CBS exports) — the command-line
// twin of Commissioner › Import. Always creates a NEW league; never touches another one.
//
//   npm run import:league -- <bundle.json> --dry-run                 review only (exit 2 when something blocks the import)
//   npm run import:league -- <bundle.json> --user you@example.com    import; you manage your team and are commissioner
//
// Options:
//   --user <email>            the importing account (required to import): it becomes the new league's commissioner and
//                             the manager of --team, and that team gets no invite link. Use the owner's own account;
//                             demo accounts (@ctedynasty.local, public password) are refused.
//   --team <key>              your team's key in the bundle (default: the bundle's primary commissioner)
//   --resolve <rowId>=<id>    player for a roster row (row ids are printed by --dry-run; use SKIP to leave him off)
//   --fab <key>=<amount>      remaining FAB for a team (default: the bundle's known values; others unknown)
//   --accept-standings        import even when the standings check finds differences
//   --csv <roster.csv>        replace the bundle's rosters with a CBS "Roster Overview (all teams)" CSV first
import fs from "node:fs";
import { db } from "@/lib/db";
import { parseBundle } from "@/lib/import/bundle";
import { parseRosterCsv } from "@/lib/import/csv";
import { buildImportPlan, defaultResolutions, importBlockers, resolveRows, rosterSummaries, type ImportResolutions } from "@/lib/import/plan";
import { createImportDraft, executeImport, loadPlayerIndex, warmImportedLeague } from "@/lib/import/server";
import { appBaseUrl, isDemoEmail } from "@/lib/site";

const args = process.argv.slice(2);
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const opts = (name: string): string[] => {
  const out: string[] = [];
  for (let v = opt(name); v !== undefined; v = opt(name)) out.push(v);
  return out;
};
const flag = (name: string): boolean => {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
};

async function main() {
  const dryRun = flag("--dry-run");
  const acceptStandings = flag("--accept-standings");
  const email = opt("--user");
  const teamKey = opt("--team");
  const csvPath = opt("--csv");
  const resolves = opts("--resolve");
  const fabs = opts("--fab");
  const file = args[0];
  if (!file) {
    console.error("Usage: npm run import:league -- <bundle.json> [--dry-run] [--user email] [--team key] [--resolve rowId=playerId] [--fab key=amount] [--csv roster.csv]");
    process.exitCode = 1;
    return;
  }
  const parsed = parseBundle(fs.readFileSync(file, "utf8"));
  if (!parsed.ok) {
    console.error("The bundle is not valid:\n  " + parsed.errors.join("\n  "));
    process.exitCode = 1;
    return;
  }
  let bundle = parsed.bundle;
  if (csvPath) {
    const c = parseRosterCsv(fs.readFileSync(csvPath, "utf8"), bundle.teams);
    if (!c.ok) throw new Error(c.error);
    bundle = { ...bundle, rosters: { ...bundle.rosters, ...c.rosters } };
    console.log(`Rosters from the CSV: ${Object.keys(c.rosters).length} teams, ${c.players} players${c.warnings.length ? ` (${c.warnings.join(" ")})` : ""}`);
  }
  const { idx, players } = await loadPlayerIndex(true);
  const plan = buildImportPlan(bundle, idx, parsed.problems);
  const res: ImportResolutions = defaultResolutions(plan);
  if (teamKey) res.myTeamKey = teamKey;
  res.acceptStandings = acceptStandings;
  for (const r of resolves) {
    const [row, id] = r.split("=");
    if (row && id) res.players[row] = id;
  }
  for (const f of fabs) {
    const [k, v] = f.split("=");
    if (k) res.fab[k] = v === "" || v === undefined ? null : Number(v);
  }
  const resolved = resolveRows(plan, res);
  const sums = rosterSummaries(plan, resolved, players);
  const blockers = importBlockers(plan, res, resolved);

  // ── the dry-run report ──
  const L = plan.league;
  console.log(`\n${L.name} · ${L.season} · Week ${L.currentWeek} · ${plan.teams.length} teams`);
  console.log(`Divisions: ${plan.settings.general.divisions.map((d) => d.name).join(", ")}${plan.settings.general.conferences.length ? ` · conferences: ${plan.settings.general.conferences.map((c) => c.name).join(", ")}` : ""}`);
  console.log(`\nPlayers: ${plan.rows.length} · sure ${plan.matchCounts.sure} · defenses ${plan.matchCounts.dst} · probably ${plan.matchCounts.probably} · need you ${plan.matchCounts.needsYou}`);
  for (const r of plan.rows.filter((x) => x.match.grade !== "SURE")) {
    const pick = res.players[r.id] ?? r.match.playerId ?? "—";
    console.log(`  [${r.match.grade}] ${r.id}  ${r.cbsName} ${r.pos} ${r.nflTeam ?? "FA"} → ${pick === "SKIP" ? "left off" : (players.get(pick)?.fullName ?? pick)}  (${r.match.method})`);
    if (r.match.grade === "NEEDS_YOU") for (const c of r.match.candidates) console.log(`      candidate ${c.id}: ${c.fullName} ${c.position} ${c.team ?? "FA"}`);
  }
  console.log("\nRosters (active / bench / IR · salary vs file):");
  for (const s of sums) {
    const t = plan.teams.find((x) => x.key === s.key)!;
    const ok = Math.round(s.bundleSalary) === s.importSalary ? "=" : "≠";
    console.log(`  ${t.teamName.padEnd(28)} ${s.counts.active}/${s.counts.bench}/${s.counts.ir}  $${s.importSalary} ${ok} $${Math.round(s.bundleSalary)}${s.warnings.length ? "  ! " + s.warnings.join(" ") : ""}`);
  }
  const bad = plan.standings.filter((s) => !s.recordOk || !s.pointsOk);
  console.log(`\nStandings check: ${plan.standings.length - bad.length}/${plan.standings.length} match (W-L-T exact, PF/PA within 0.6)`);
  for (const s of bad) console.log(`  ≠ ${s.key}: app ${s.computed.w}-${s.computed.l}-${s.computed.t} ${s.computed.pf}/${s.computed.pa} vs file ${s.bundle?.w}-${s.bundle?.l}-${s.bundle?.t} ${s.bundle?.pf}/${s.bundle?.pa}`);
  console.log(`Schedule: ${plan.schedule.finalGames} final games (weeks ${plan.schedule.finalWeeks.join(",")}) · ${plan.schedule.upcomingGames} upcoming · playoff weeks ${plan.schedule.playoffWeeks.join(",")}`);
  console.log(`Picks: ${plan.picks.length} · traded ${plan.picks.filter((p) => p.owner !== p.originalTeam).length} · conditional ${plan.picks.filter((p) => p.conditional).length} · to confirm ${plan.picks.filter((p) => p.needsReview).length} · unresolved notes ${plan.picksUnresolved.length}`);
  console.log(`Trade history: ${plan.trades.length} lines`);
  console.log(`FAB: $${plan.fab.budget} budget · known for ${Object.values(res.fab).filter((v) => v !== null && v !== undefined).length} of ${plan.teams.length} teams`);
  console.log(`Your team: ${res.myTeamKey ?? "(not set: use --team)"}`);
  console.log(`Importing account: ${email ? `${email}${isDemoEmail(email) ? " (a demo account: refused)" : ""}` : "(not set: pass --user your@email to import)"}`);
  if (blockers.length) console.log(`\nBlocking the import:\n  ${blockers.join("\n  ")}`);
  else console.log("\nReady to import.");

  if (dryRun) {
    if (blockers.length) process.exitCode = 2;
    return;
  }
  if (blockers.length) {
    process.exitCode = 2;
    return;
  }

  // ── import ──
  // the importing account becomes the league's commissioner and manages --team: never guess it
  if (!email) throw new Error("Pass --user <your email>: that account becomes the new league's commissioner and manages your team. Use your own account, not a demo one.");
  if (isDemoEmail(email)) throw new Error(`${email} is a demo account (its password is public). Import with your own account.`);
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user) throw new Error(`No user with the email ${email}. Sign up on the site first, then import.`);
  console.log(`\nImporting as ${user.email}: commissioner, manager of ${res.myTeamKey}.`);
  const draft = await createImportDraft(bundle, { userId: user.id, fromLeagueId: null });
  if (!draft.ok) throw new Error(draft.error);
  const out = await executeImport(draft.run.id, { userId: user.id, fromLeagueId: null }, res);
  if (!out.ok) {
    console.error(`\nImport failed: ${out.error}`);
    if (out.blockers) console.error("  " + out.blockers.join("\n  "));
    process.exitCode = 1;
    return;
  }
  console.log(`\nImported into a new league (${out.leagueId}). Computing playoff odds…`);
  await warmImportedLeague(out.leagueId);
  console.log(JSON.stringify(out.counts));
  const invites = await db.invite.findMany({ where: { leagueId: out.leagueId } });
  const teams = new Map((await db.team.findMany({ where: { leagueId: out.leagueId } })).map((t) => [t.id, t.name]));
  console.log("\nInvite links:");
  for (const i of invites) console.log(`  ${(teams.get(i.teamId ?? "") ?? "").padEnd(28)} ${i.role.padEnd(15)} ${appBaseUrl()}/signup?code=${i.code}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
