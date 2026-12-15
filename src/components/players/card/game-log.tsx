"use client";
// Player card (S4-F) Game Log tab: this week on top (with its PROJ and OPRK: this tab is reached without Overview),
// What's Left (the rest of the regular season, then the fantasy playoff rounds), then every game played, newest
// first (rows expand to the full box score).
import { SectionHeader } from "@/components/ui/core";
import { PlayedRow, UpcomingRow } from "../game-log-table";
import { pts } from "./bits";
import type { CardHead, CardLog } from "./types";

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <span className="text-footnote text-muted">
      <span className="t-label">{label}:</span> <b className="t-figure text-figure-md text-ink">{value}</b>
    </span>
  );
}

export function GameLogTab({ head, data }: { head: CardHead; data: CardLog }) {
  const sumProj = (rows: CardLog["coming"]) => rows.reduce((a, r) => a + (r.proj ?? 0), 0);
  const playoffRows = data.playoffs.flatMap((p) => p.rows);
  return (
    <div className="space-y-7 px-4 pb-8 pt-4">
      {data.thisWeek && (
        <section aria-label="This week">
          <SectionHeader title={`This Week · Week ${data.thisWeek.week}`} />
          <ul>
            <UpcomingRow r={data.thisWeek} />
          </ul>
        </section>
      )}
      {data.coming.length > 0 && (
        <section aria-label="Coming up">
          <SectionHeader
            title="Coming Up"
            info="The rest of the fantasy regular season. OPRK = the opponent's rank against the position this season (1 = allows the fewest points): red is a tough matchup, green an easy one."
            infoTitle="Coming Up"
            action={<Sum label="Proj" value={pts(sumProj(data.coming))} />}
          />
          <ul>
            {data.coming.map((r) => (
              <UpcomingRow key={r.week} r={r} />
            ))}
          </ul>
        </section>
      )}
      {data.playoffs.length > 0 && (
        <section aria-label="Fantasy playoffs">
          <SectionHeader title="Fantasy Playoffs" action={<Sum label="Proj" value={pts(sumProj(playoffRows))} />} />
          <ul>
            {data.playoffs.flatMap((p) => p.rows.map((r) => <UpcomingRow key={r.week} r={r} round={p.round} />))}
          </ul>
        </section>
      )}
      <section aria-label="Played">
        <SectionHeader
          title="Played"
          action={
            <span className="text-footnote text-muted">
              <b className="t-figure text-figure-md text-ink">{pts(data.totals.pts)}</b> pts · {data.totals.games} game{data.totals.games === 1 ? "" : "s"}
            </span>
          }
        />
        {data.played.length ? (
          <ul>
            {data.played.map((r) => (
              <PlayedRow key={r.week} r={r} />
            ))}
          </ul>
        ) : (
          <p className="text-subhead text-muted">No games played yet in {head.season}.</p>
        )}
      </section>
    </div>
  );
}
