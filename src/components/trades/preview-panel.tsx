"use client";
// Live evaluation panel: the verdict + fairness bar, rule problems, then what each team gets (asset rows with value)
// and its cap / roster / waiver budget impact. Shared by the trade builder and the calculator. How values are built is
// behind ⓘ. `hide` drops messages the page already states once (the builder's "trading is closed" window line, I-075),
// so the red list covers deal problems only. An empty side prints 0 (fmtValue, I-156). Problems are bordered Alerts
// (tone glyph, no tint; S6): one for the errors, then one for the warnings.
import { Loader2 } from "lucide-react";
import { Alert, InfoButton, TeamName } from "@/components/ui/core";
import { useTeamLabel } from "@/components/ui/manager-names";
import { cn } from "@/lib/utils";
import { fmtValue, OUTLOOK_LABEL } from "@/lib/value/model";
import type { TradePreview } from "@/lib/trades/evaluate";
import type { TeamImpact } from "@/lib/trades/rules";
import { AssetLine } from "@/components/trades/trade-card";
import { CapLine, FairnessMeter, TeamText } from "@/components/trades/value-display";

export interface PreviewResponse {
  evaluation: TradePreview;
  validation: { errors: string[]; warnings: string[]; impacts: TeamImpact[] } | null;
}

/** One Alert per tone: a single message as a line, several as a list (errors first, then warnings). */
function Problems({ tone, items, teams }: { tone: "error" | "warn"; items: string[]; teams: { id: string; name: string }[] }) {
  if (!items.length) return null;
  const line = (t: string) => <TeamText text={t} teams={teams} wrap nameClassName="font-medium" />;
  return (
    <Alert tone={tone} className="text-footnote">
      {items.length === 1 ? (
        <p>{line(items[0]!)}</p>
      ) : (
        <ul className="list-disc space-y-1 pl-4">
          {items.map((t) => (
            <li key={t}>{line(t)}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
}

export function PreviewPanel({
  preview,
  loading,
  capEnabled,
  emptyText = "Add players, picks or waiver budget to see the evaluation.",
  hide,
}: {
  preview: PreviewResponse | null;
  loading: boolean;
  capEnabled: boolean;
  emptyText?: string;
  /** messages the page already says once (the closed trading window): left out of the problem list */
  hide?: (string | null | undefined)[];
}) {
  const teamLabel = useTeamLabel();
  const ev = preview?.evaluation;
  if (!ev || !ev.assets.length) {
    return (
      <div className="flex items-center gap-2 rounded-card bg-sunken px-4 py-6 text-callout text-muted">
        {loading && <Loader2 size={15} className="animate-spin" aria-hidden />}
        {emptyText}
      </div>
    );
  }
  const maxValue = Math.max(10, ...ev.assets.map((a) => a.value));
  const multi = ev.teams.length > 2;
  const teamOf = new Map(ev.teams.map((t) => [t.teamId, { id: t.teamId, name: t.name }]));
  // rule problems and warnings name a team ("Gridiron Gang would have 27 active players"): set its manager in front
  const problemTeams = [...teamOf.values()];
  const impacts = new Map((preview?.validation?.impacts ?? []).map((i) => [i.teamId, i]));
  const errors = (preview?.validation?.errors ?? []).filter((e) => !hide?.includes(e));
  const warnings = preview?.validation ? preview.validation.warnings : ev.warnings;
  return (
    <div className={cn("space-y-3 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="t-head text-ink">Evaluation</h3>
          <InfoButton title="How Values Work">
            <p className="text-callout font-normal text-ink">
              Values: {ev.mode === "auto" ? "each asset for the team receiving it (team outlook)" : `${OUTLOOK_LABEL[ev.mode]} weighting for every team`}. Side totals include a consolidation adjustment — one stud is worth more than two mid-level pieces with the
              same raw sum.
            </p>
          </InfoButton>
        </div>
        <FairnessMeter
          teams={ev.teams.map((t) => ({ teamId: t.teamId, name: t.name, label: teamLabel({ id: t.teamId, name: t.name }), received: t.received, net: t.net, outlook: t.outlook }))}
          fairness={ev.fairness}
          verdict={ev.verdict}
          tone={ev.verdictTone}
        />
      </section>
      <Problems tone="error" items={errors} teams={problemTeams} />
      <Problems tone="warn" items={warnings} teams={problemTeams} />
      <div className={cn("grid gap-3", multi ? "xl:grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2")}>
        {ev.teams.map((t) => {
          const incoming = ev.assets.filter((a) => a.toTeamId === t.teamId);
          const imp = impacts.get(t.teamId);
          return (
            <section key={t.teamId} className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-3">
                <span className="flex min-w-0 items-baseline text-headline text-ink" title={`${teamLabel({ id: t.teamId, name: t.name })} gets`}>
                  <TeamName team={{ id: t.teamId, name: t.name }} />
                  <span className="shrink-0 whitespace-pre"> gets</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="t-figure block text-figure text-ink">{fmtValue(t.received)}</span>
                  {Math.abs(t.consolidation) >= 0.5 && <span className="numeral block text-footnote text-muted">raw {fmtValue(t.receivedRaw)}</span>}
                </span>
              </div>
              <div className="divide-y divide-line/70 px-4">
                {incoming.length ? (
                  incoming.map((a) => <AssetLine key={a.key} asset={a} maxValue={maxValue} dense from={multi ? teamOf.get(a.fromTeamId) : undefined} />)
                ) : (
                  <p className="py-2 text-footnote text-muted">Nothing yet.</p>
                )}
              </div>
              {(t.cap || t.roster) && (
                <div className="space-y-0.5 border-t border-line/70 px-4 py-2.5">
                  {capEnabled && t.cap && (
                    <div>
                      <CapLine before={t.cap.before} after={t.cap.after} cap={t.cap.cap} label="Cap" />
                    </div>
                  )}
                  {capEnabled && t.cap && t.cap.nextAfter !== t.cap.nextBefore && (
                    <div>
                      <CapLine before={t.cap.nextBefore} after={t.cap.nextAfter} cap={t.cap.nextCap} label="Next yr" />
                    </div>
                  )}
                  {t.roster && (
                    <div className="numeral text-footnote leading-5">
                      <span className="text-muted">Roster</span>{" "}
                      <span className="text-ink">
                        {t.roster.activeBefore} → <b className={cn(t.roster.overflow > 0 && t.roster.activeAfter > t.roster.activeBefore && "text-loss")}>{t.roster.activeAfter}</b> / {t.roster.max}
                      </span>
                      {imp && imp.faabAfter !== imp.faabBefore && (
                        <span className="ml-2 text-muted">
                          Budget ${imp.faabBefore} → <b className="text-ink">${imp.faabAfter}</b>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
