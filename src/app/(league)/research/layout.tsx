// Research: the large title (+ the player search on md+; phones search from the top bar's [data-tb-search]) and the
// sticky sub-tab strip over each sub-tab's page
// (News · Stats · Rankings · Depth Charts · Trends · ADP · Injuries). Filters live in each page's query string.
import { PlayerSearchButton } from "@/components/players/player-search-sheet";
import { ResearchTabs } from "@/components/research/research-tabs";
import { PageHeader } from "@/components/ui/core";

export default function ResearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-research="">
      <PageHeader title="Research" className="mb-1 flex-nowrap items-center sm:mb-1" actions={<PlayerSearchButton mode="all" variant="icon" className="-my-1.5 -mr-2 hidden md:grid" />} />
      <ResearchTabs />
      {children}
    </div>
  );
}
