// Commissioner sub-navigation: the kit's underline tab strip (TabLinks), passed by each /commissioner page to its
// PageHeader `nav` slot so it sits directly under the page name. Labels and order come from COMMISH_PAGES
// (nav-config's one title map), so the strip, the desktop menu and the page titles never disagree. Server-safe.
import { COMMISH_PAGES } from "@/components/layout/nav-config";
import { TabLinks } from "@/components/ui/core";
import { cn } from "@/lib/utils";

/** The commissioner pages' href keys, e.g. "/commissioner/settings/scoring". */
export type CommishPage = (typeof COMMISH_PAGES)[number]["href"];

export function CommishNav({ active, className }: { active: CommishPage; className?: string }) {
  return (
    <TabLinks
      tabs={COMMISH_PAGES.map((p) => ({ key: p.href, label: p.short ?? p.title, href: p.href }))}
      active={active}
      ariaLabel="Commissioner pages"
      className={cn("mb-0", className)}
    />
  );
}
