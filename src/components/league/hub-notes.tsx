// The League hub's League Notes (section id="notes"; announcement notifications land here as /league#notes): one
// collapsed row per note (I-053) — the commissioner's standing message ("From the Commissioner · Welcome to …") first,
// then the announcements (pinned first) — each opening in place to the full text (with its author and time). Four rows
// show, the rest behind "Show More". Commissioners get a "Post" link to Commissioner › System.
// Server component (each row is a native <details>; the list's Show More is the kit's client ShowMore).
import { ChevronDown, Megaphone, Pin } from "lucide-react";
import { Avatar, MoreLink, Note, SectionHeader } from "@/components/ui/core";
import { ShowMore } from "@/components/ui/client";
import { RichText } from "@/components/community/rich-text";
import { plainText } from "@/lib/chat/format";
import { fmtDateTime } from "@/lib/commissioner/time";
import { cn, timeAgo } from "@/lib/utils";
import type { HubNotes } from "@/lib/hub/load";

/** One note as a collapsed row: the title and a one-line preview; open, the preview gives way to the full text. */
function NoteRow({ icon, title, preview, children }: { icon: React.ReactNode; title: React.ReactNode; preview: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 transition-colors duration-press [&::-webkit-details-marker]:hidden [@media(hover:hover)]:hover:text-accent">
        <span aria-hidden className="grid w-5 shrink-0 place-items-center text-muted">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-subhead font-bold text-ink">{title}</span>
          <span className="block truncate text-footnote text-muted group-open:hidden">{preview}</span>
        </span>
        <ChevronDown size={12} aria-hidden className="shrink-0 text-muted transition-transform duration-quick group-open:rotate-180" />
      </summary>
      <div className="pb-3 pl-8">{children}</div>
    </details>
  );
}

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
  const rows = [
    message ? (
      <li key="message">
        <NoteRow icon={<Megaphone size={18} />} title="From the Commissioner" preview={plainText(message, 160)}>
          <p className="max-w-[70ch] whitespace-pre-line text-body text-article [text-wrap:pretty]">{message}</p>
        </NoteRow>
      </li>
    ) : null,
    ...announcements.map((a) => (
      <li key={a.id}>
        <NoteRow
          icon={a.pinned ? <Pin size={16} className="text-accent" /> : <Megaphone size={18} />}
          title={
            <>
              {a.pinned && <span className="sr-only">Pinned: </span>}
              {a.title}
            </>
          }
          preview={plainText(a.body, 160)}
        >
          <div className="flex min-w-0 items-center gap-1.5 text-footnote text-muted">
            {a.author && <Avatar name={a.author.name} src={a.author.avatarUrl} size={18} />}
            <span className="truncate">{a.author?.name ?? "League Office"}</span>
            <span aria-hidden>·</span>
            <time className="shrink-0" dateTime={a.createdAt.toISOString()} title={fmtDateTime(a.createdAt, timezone, { withYear: true })} suppressHydrationWarning>
              {timeAgo(a.createdAt, timezone)}
            </time>
          </div>
          <RichText text={a.body} meId={meId} className="mt-1.5 block max-w-[70ch] text-body text-ink [text-wrap:pretty]" />
        </NoteRow>
      </li>
    )),
  ].filter(Boolean);
  return (
    <section id="notes" aria-labelledby="notes-title" className={cn("scroll-mt-3", className)}>
      <SectionHeader
        id="notes-title"
        title="League Notes"
        info={
          <p>
            The commissioner&apos;s message and league-wide announcements, one row each: tap a row to read it. Pinned posts stay on top.
            {isCommish ? " Post one from Commissioner › System: it can also notify every manager and post in chat." : ""}
          </p>
        }
        infoTitle="About League Notes"
        action={isCommish ? <MoreLink href="/commissioner/system">Post</MoreLink> : undefined}
        className="mb-1"
      />
      {rows.length ? (
        <ShowMore as="ul" initial={4} className="[&>li+li]:border-t [&>li+li]:border-line">
          {rows}
        </ShowMore>
      ) : (
        <Note className="px-0">No announcements yet.</Note>
      )}
    </section>
  );
}
