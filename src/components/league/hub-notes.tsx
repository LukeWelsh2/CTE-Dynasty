// The League hub's League Notes (section id="notes"; announcement notifications land here as /league#notes): the
// commissioner's standing message in a grey box, then the announcements (pinned first, author and time, the
// markdown-lite body) — three shown, the rest behind "Show More". Commissioners get a "Post" link to Emails & Jobs.
// Server component (the list's Show More is the kit's client ShowMore).
import { Pin } from "lucide-react";
import { Avatar, GreyBox, MoreLink, Note, SectionHeader } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { RichText } from "@/components/community/rich-text";
import { fmtDateTime } from "@/lib/commissioner/time";
import { cn, timeAgo } from "@/lib/utils";
import type { HubNotes } from "@/lib/hub/load";

export function HubNotesSection({
  data,
  isCommish,
  meId,
  timezone,
  className,
}: {
  data: HubNotes;
  isCommish: boolean;
  meId: string;
  timezone: string;
  className?: string;
}) {
  const { message, announcements } = data;
  return (
    <section id="notes" aria-labelledby="notes-title" className={cn("scroll-mt-3", className)}>
      <SectionHeader
        id="notes-title"
        title="League Notes"
        info={
          <p>
            The commissioner&apos;s message and league-wide announcements. Pinned posts stay on top.
            {isCommish ? " Post one from Commissioner › Emails & Jobs: it can also notify every manager and post in chat." : ""}
          </p>
        }
        infoTitle="About League Notes"
        action={isCommish ? <MoreLink href="/commissioner/system">Post</MoreLink> : undefined}
        className="mb-1"
      />
      {message && (
        <GreyBox title="From the Commissioner" className="mb-2 mt-2">
          <p className="max-w-[70ch] whitespace-pre-line text-body text-article [text-wrap:pretty]">{message}</p>
        </GreyBox>
      )}
      {announcements.length ? (
        <ShowMore as="ul" initial={3} className="[&>li+li]:border-t [&>li+li]:border-line">
          {announcements.map((a) => (
            <li key={a.id} className="py-3">
              <h3 className="flex items-start gap-1.5 text-headline text-ink">
                {a.pinned && <Pin size={14} className="mt-[3px] shrink-0 text-brand-600 dark:text-brand-400" aria-label="Pinned" />}
                <span className="min-w-0 [text-wrap:pretty]">{a.title}</span>
              </h3>
              <div className="mt-1 flex min-w-0 items-center gap-1.5 text-footnote text-muted">
                {a.author && <Avatar name={a.author.name} src={a.author.avatarUrl} size={18} />}
                <span className="truncate">{a.author?.name ?? "League Office"}</span>
                <span aria-hidden>·</span>
                <time className="shrink-0" dateTime={a.createdAt.toISOString()} title={fmtDateTime(a.createdAt, timezone, { withYear: true })} suppressHydrationWarning>
                  {timeAgo(a.createdAt)}
                </time>
              </div>
              <RichText text={a.body} meId={meId} className="mt-1.5 block max-w-[70ch] text-body text-ink [text-wrap:pretty]" />
            </li>
          ))}
        </ShowMore>
      ) : (
        !message && <Note className="px-0">No announcements yet.</Note>
      )}
    </section>
  );
}
