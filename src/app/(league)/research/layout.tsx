// Research (the phone tab bar's Research tab and the desktop Research section): the page name, the sub-tab strip and
// the sub-page under it. Player search lives in the shell (the phone top bar's magnifier opens the Search Players sheet,
// with its Add / Claim actions; from md the global search reaches the same player cards), so the head has no actions.
import { HydrationSlot } from "@/components/layout/hydration-slot";
import { ResearchTabs } from "@/components/research/research-tabs";
import { PageHeader } from "@/components/ui/core";

export default function ResearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-research="">
      <PageHeader title="Research" className="flex-nowrap items-center" />
      <ResearchTabs />
      {/* the sub-page's router waits for research/error.tsx: keep it out from directly under this <div> (hydration-slot.tsx) */}
      <HydrationSlot>{children}</HydrationSlot>
    </div>
  );
}
