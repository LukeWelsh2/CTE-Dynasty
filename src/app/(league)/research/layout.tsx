// Research (the phone tab bar's Research tab and the desktop Research section): the page name, the sub-tab strip and
// the sub-page under it. Player search lives in the shell (the phone top bar's magnifier opens the Search Players sheet,
// with its Add / Claim actions; from md the global search reaches the same player cards), so the head has no actions.
// The kicker (S2) is the data line every sub-tab reads: "Stats Through Week 14" (the current week once none of its NFL
// games is still to start, as the Stats tab counts it), or the season before any game.
import { HydrationSlot } from "@/components/layout/hydration-slot";
import { ResearchTabs } from "@/components/research/research-tabs";
import { PageHeader } from "@/components/ui/core";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";

async function statsKicker(): Promise<string> {
  const ctx = await getLeagueContext();
  try {
    const pre = await db.nflGame.count({ where: { season: ctx.season, seasonType: "REG", week: ctx.week, state: "pre" } });
    const through = Math.max(0, pre > 0 ? ctx.week - 1 : ctx.week);
    return through > 0 ? `Stats Through Week ${through}` : `${ctx.season} Season`;
  } catch {
    return `${ctx.season} Season`;
  }
}

export default async function ResearchLayout({ children }: { children: React.ReactNode }) {
  const kicker = await statsKicker();
  return (
    <div data-research="">
      <PageHeader kicker={kicker} title="Research" className="flex-nowrap items-center" />
      <ResearchTabs />
      {/* the sub-page's router waits for research/error.tsx: keep it out from directly under this <div> (hydration-slot.tsx) */}
      <HydrationSlot>{children}</HydrationSlot>
    </div>
  );
}
