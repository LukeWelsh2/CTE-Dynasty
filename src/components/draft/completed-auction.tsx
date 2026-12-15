// The auction room once an auction is complete (server component): a compact pointer. Draft Results
// (/draft/results?id=…) is the one home of the recap — every sale, the spending by team and by position — so this page
// keeps the summary figures (sold · spent · top sale · top spender), the way there and the commissioner's controls.
import { Gavel, ListOrdered } from "lucide-react";
import type { Draft } from "@prisma/client";
import { ButtonCard, ButtonStack, PageHeader, SummaryStrip, YouTag } from "@/components/ui/core";
import { teamLabel } from "@/lib/manager-label";
import type { auctionResults } from "@/lib/draft/results";
import { spendingByPosition } from "@/lib/draft/results";
import { fmtDateTime } from "@/lib/draft/time";
import { fmtMoney } from "@/lib/utils";
import { DraftControls } from "./draft-controls";

export function CompletedAuction({
  draft,
  results,
  isCommish,
  timezone,
  myTeamId = null,
  managers,
  nav,
}: {
  draft: Draft;
  results: Awaited<ReturnType<typeof auctionResults>>;
  isCommish: boolean;
  timezone: string;
  myTeamId?: string | null;
  /** teamId → manager first name (loadManagerFirstNames): "Avery - Gridiron Gang" */
  managers: Readonly<Record<string, string>>;
  /** the page's switch to the other auctions, under the title */
  nav?: React.ReactNode;
}) {
  const teamTitle = (t: { id: string; name: string }) => teamLabel(t.name, managers[t.id]);
  const rows = [...results.rows].sort((a, b) => b.price - a.price);
  const total = rows.reduce((a, r) => a + r.price, 0);
  const spend = spendingByPosition(rows);
  const top = rows[0];
  const spender = spend[0];
  const kind = ((draft.settings ?? {}) as Record<string, unknown>).kind === "FREE_AGENT" ? "Free-Agent Auction" : "Salary Auction";
  const resultsHref = `/draft/results?id=${draft.id}`;
  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`${kind} · Complete`}
        title={draft.name}
        shortTitle="Auction"
        subtitle={draft.completedAt ? `Finished ${fmtDateTime(draft.completedAt, timezone)}` : undefined}
        className="!mb-0"
        nav={nav}
      />

      {top && (
        <SummaryStrip
          items={[
            { label: "Sold", value: rows.length, sub: results.passed ? `${results.passed} passed` : "players" },
            { label: "Spent", value: fmtMoney(total), sub: `$${(total / rows.length).toFixed(1)} avg`, title: `${fmtMoney(total)} spent` },
            { label: "Top Sale", value: fmtMoney(top.price), sub: top.player.fullName, title: `${top.player.fullName} · ${teamTitle(top.team)}` },
            {
              label: "Spender",
              value: spender ? fmtMoney(spender.total) : "—",
              sub: spender ? (
                <>
                  {spender.team.abbrev}
                  {spender.team.id === myTeamId && <YouTag />}
                </>
              ) : undefined,
              title: spender ? teamTitle(spender.team) : undefined,
            },
          ]}
        />
      )}

      <ButtonStack label="Auction results" className="sm:grid-cols-2 lg:max-w-3xl">
        <ButtonCard href={resultsHref} icon={<ListOrdered aria-hidden />} title="See Draft Results" subtitle="All sales and team spending" />
        <ButtonCard href="/draft" icon={<Gavel aria-hidden />} title="Draft Center" subtitle="Upcoming drafts, the order and the rooms" />
      </ButtonStack>

      {isCommish && results.source === "LOTS" && (
        <section className="card px-4 py-3" aria-label="Commissioner controls">
          <div className="eyebrow mb-2">Commissioner</div>
          <DraftControls draftId={draft.id} status={draft.status} type="AUCTION" hasActivity={rows.length > 0} compact />
          <p className="mt-2 text-footnote text-muted">Undoing a sale re-opens the auction (paused).</p>
        </section>
      )}
    </div>
  );
}
