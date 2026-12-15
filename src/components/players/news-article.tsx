// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// NewsArticle (Stage 4 shared piece, S4-A). Server-safe: no hooks. The one article body used by the player card's
// in-card article (S4-F) and Research's story sheet (S4-B).
//
// FROZEN PROPS (add optional props only):
//
//   <NewsArticle
//     headline={string}
//     body?={string | null}            the story text; blank lines / line breaks split paragraphs
//     analysis?={string | null}        the fantasy take, in a grey box headed "Fantasy Analysis"
//     publishedAt={Date | string}      shown as "3h ago · Tue, Dec 8, 11:33 PM" in the league time zone
//     tz={string}                      settings.general.timezone
//     url?={string | null}             the original story: one neutral link-out, "Read the Full Story" (new tab)
//     players?={{ id, name }[]}        "In This Story": a name chip (Figtree, sentence case) per player, linking to the
//                                      player's page
//     className?
//   />
//
// Never shows an outlet or reporter name: every paragraph (and the headline) goes through stripOutletCredit
// (@/lib/players/news-text), which drops credit clauses and any sentence that still names an outlet or sportsbook.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
import Link from "next/link";
import { GreyBox, buttonClass, chipClass } from "@/components/ui/core";
import { NewsMark } from "@/components/ui/icons";
import { stripOutletCredit } from "@/lib/players/news-text";
import { cn, timeAgo } from "@/lib/utils";

export interface NewsArticleProps {
  headline: string;
  body?: string | null;
  analysis?: string | null;
  publishedAt: Date | string;
  tz: string;
  url?: string | null;
  players?: { id: string; name: string }[];
  className?: string;
}

/** Scores and records read with an en dash ("22–20", "3–7"). */
const dashes = (s: string) => s.replace(/\b(\d{1,3})-(\d{1,3})\b/g, "$1–$2");

/** Paragraphs without outlet credits; a paragraph left empty is dropped. */
function paragraphs(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\n+/)
    .map((p) => dashes(stripOutletCredit(p)))
    .filter(Boolean);
}

function when(at: Date | string, tz: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tz }).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(d);
  }
}

/** Only an http(s) link leaves the site. */
function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function NewsArticle({ headline, body, analysis, publishedAt, tz, url, players, className }: NewsArticleProps) {
  const title = dashes(stripOutletCredit(headline) || headline.trim());
  const take = paragraphs(analysis);
  const story = paragraphs(body);
  // a story whose body only repeats the take shows it once
  const storyShown = story.join(" ") === take.join(" ") ? [] : story;
  const href = safeUrl(url);
  const at = new Date(publishedAt);
  const iso = Number.isNaN(at.getTime()) ? undefined : at.toISOString();
  return (
    <article className={cn("text-ink", className)}>
      <h2 className="text-title-2 text-ink [text-wrap:pretty]">{title}</h2>
      <p className="mt-1 text-footnote text-muted">
        <time dateTime={iso} suppressHydrationWarning>
          {iso ? timeAgo(at, tz) : ""}
          {iso ? " · " : ""}
          {when(publishedAt, tz)}
        </time>
      </p>
      {take.length > 0 && (
        <GreyBox className="mt-3" title="Fantasy Analysis" icon={<NewsMark size={14} className="text-news" />}>
          <div className="space-y-3">
            {take.map((p, i) => (
              <p key={i} className="max-w-[70ch] [text-wrap:pretty]">
                {p}
              </p>
            ))}
          </div>
        </GreyBox>
      )}
      {storyShown.length > 0 && (
        <div className="mt-4 space-y-3 text-body text-article">
          {storyShown.map((p, i) => (
            <p key={i} className="max-w-[70ch] [text-wrap:pretty]">
              {p}
            </p>
          ))}
        </div>
      )}
      {take.length === 0 && storyShown.length === 0 && <p className="mt-3 text-callout text-muted">Only a headline was published for this story.</p>}
      {players && players.length > 0 && (
        <div className="mt-5">
          <h3 className="t-label text-muted">In This Story</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {players.map((p) => (
              <li key={p.id}>
                <Link href={`/players/${encodeURIComponent(p.id)}`} className={chipClass(false, "md", undefined, { name: true })}>
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "md", "mt-5 w-full")}>
          Read the Full Story
        </a>
      )}
    </article>
  );
}
