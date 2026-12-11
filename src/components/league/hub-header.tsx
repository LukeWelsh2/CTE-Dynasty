// The League hub's top (REF/50; proto hubHeader + the tiles): the league's identity in Roster's header layout — the
// league logo a commissioner uploaded (else the ink disc with the white trophy; both read from the league context), the
// league name, where the season stands, the viewer's place — then the To Do chips
// (what needs you, hidden when nothing does) and the five quick tiles. Server component.
import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import { QuickTiles, type QuickTile } from "@/components/ui/tiles";
import { PublishShellContext } from "@/components/ui/shell-context";
import { LiveDot, TeamName } from "@/components/ui/core";
import { getLeagueContextOrNull } from "@/lib/league";
import { LeagueMark } from "@/components/ui/league-mark";
import { cn } from "@/lib/utils";
import type { HubHeaderLines, TodoChip } from "@/lib/hub/values";

/** A line with a shorter form under 375px wide. */
export function Fit({ text, short }: { text: string; short: string }) {
  if (text === short) return <>{text}</>;
  return (
    <>
      <span className="max-[374px]:hidden">{text}</span>
      <span className="hidden max-[374px]:inline">{short}</span>
    </>
  );
}

export async function HubIdentity({ name, lines, className }: { name: string; lines: HubHeaderLines | null; className?: string }) {
  // the request's league context (cached: the page loaded it already) for the logo and the viewer's team
  const ctx = await getLeagueContextOrNull();
  const logoUrl = ctx?.league.logoUrl ?? null;
  const myTeam = ctx?.myTeam ?? null;
  // the team line is "<team name> · <tail>": the team name gets the manager's first name in front (the short form
  // under 375px keeps the abbreviation)
  const teamLead = myTeam ? `${myTeam.name} · ` : null;
  // the league mark: an ink disc with the white trophy (not a control, so not blue)
  const trophy = (
    <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-surface sm:h-16 sm:w-16">
      <Icon name="trophy" size={28} filled />
    </span>
  );
  return (
    <div className={cn("flex items-center gap-3", className)}>
      {/* the league's uploaded logo in the same disc (56, 64 from sm); the trophy disc without one or if its file is gone */}
      <LeagueMark logoUrl={logoUrl} shape="disc" size={null} fallback={trophy} className="h-14 w-14 sm:h-16 sm:w-16" />
      <div className="min-w-0 flex-1">
        <h1 data-large-title="league-hub" className="truncate text-title-2 text-ink">
          {name}
        </h1>
        {lines && (
          <>
            <p className="numeral truncate text-callout font-normal text-muted">
              <Fit text={lines.season} short={lines.seasonShort} />
            </p>
            <p className="numeral truncate text-callout font-normal text-muted">
              {myTeam && teamLead && lines.team.startsWith(teamLead) ? (
                <>
                  <span className="max-[374px]:hidden">
                    <TeamName team={myTeam} wrap /> · {lines.team.slice(teamLead.length)}
                  </span>
                  <span className="hidden max-[374px]:inline">{lines.teamShort}</span>
                </>
              ) : (
                <Fit text={lines.team} short={lines.teamShort} />
              )}
            </p>
          </>
        )}
      </div>
      {/* once the large title scrolls away the phone top bar shows the name, with the league's logo when one is set */}
      <PublishShellContext
        title={
          logoUrl ? (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle">
              <LeagueMark logoUrl={logoUrl} size={20} fallback={null} />
              <span className="min-w-0 truncate">{name}</span>
            </span>
          ) : (
            name
          )
        }
        largeTitleKey="league-hub"
      />
    </div>
  );
}

const CHIP_COUNT: Record<TodoChip["tone"], string> = {
  red: "bg-live text-white",
  gold: "bg-brand-600 text-white",
  brand: "bg-brand-600 text-white",
  green: "bg-brand-600 text-white",
};

/** What needs you: one row of grey chips with a count (a live dot for a draft under way). Nothing to do: nothing. */
export function TodoChips({ items, className }: { items: TodoChip[]; className?: string }) {
  if (!items.length) return null;
  return (
    // py-1 / -my-1: room for each chip's 44px hit area inside the scroller (it would clip a taller ::after)
    <nav aria-label="To do" className={cn("-mx-4 -my-1 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden", className)}>
      <ul className="flex w-max gap-2">
        {items.map((c) => (
          <li key={c.key}>
            <Link
              href={c.href}
              className="relative flex h-9 items-center gap-2 whitespace-nowrap rounded-full bg-sunken py-1 pl-1.5 pr-3.5 text-callout text-ink transition-colors duration-press after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] active:bg-pressed-fill active:duration-0 [@media(hover:hover)]:hover:bg-pressed-fill"
            >
              <span className={cn("numeral grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-count", CHIP_COUNT[c.tone])}>
                {c.count > 0 ? c.count : <LiveDot className="bg-white" />}
              </span>
              {c.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Scores · Odds · Chat · Recap · Rules (Recap opens the latest recap, else the recaps list). */
export function HubTiles({ recapHref, chatDot, className }: { recapHref: string; chatDot?: boolean; className?: string }) {
  const items: QuickTile[] = [
    { label: "Scores", icon: "scoresCircle", href: "/scoring" },
    { label: "Odds", icon: "oddsCircle", href: "/standings?view=odds" },
    { label: "Chat", icon: "chatBubble", href: "/chat", dot: chatDot },
    { label: "Recap", icon: "newsDoc", href: recapHref },
    { label: "Rules", icon: "book", href: "/rules" },
  ];
  return (
    <nav aria-label="League shortcuts" className={className}>
      <QuickTiles items={items} cols={5} className="sm:max-w-[560px]" />
    </nav>
  );
}
