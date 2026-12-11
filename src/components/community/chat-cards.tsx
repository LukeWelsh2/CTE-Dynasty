// Rich cards for automated chat posts (trades, transactions, scoring plays).
import Link from "next/link";
import { ArrowRightLeft, Megaphone, PlusCircle, MinusCircle, Zap } from "lucide-react";
import { Badge, PlayerHeadshot, TeamLogo, TeamName } from "@/components/ui/core";
import { PosPill } from "@/components/ui/fantasy";
import { useTeamLabel } from "@/components/ui/manager-names";
import type { CardPlayer, ChatCard, ChatMessageDTO } from "@/lib/chat/format";
import { cn, fmtPts } from "@/lib/utils";

const STATUS_TONE: Record<string, "green" | "red" | "amber" | "neutral" | "brand"> = {
  COMPLETED: "green",
  ACCEPTED: "brand",
  PROPOSED: "amber",
  VETOED: "red",
  REVERSED: "red",
  REJECTED: "neutral",
  CANCELLED: "neutral",
  EXPIRED: "neutral",
};

function PlayerChip({ p }: { p: CardPlayer }) {
  return (
    <Link href={`/players/${p.id}`} className="inline-flex min-h-8 min-w-0 max-w-full items-center gap-1.5 rounded-control py-0.5 hover:bg-sunken">
      <PlayerHeadshot player={p} size={24} />
      <span className="truncate text-callout font-semibold text-ink" title={p.fullName}>
        {p.fullName}
      </span>
      <PosPill pos={p.position} />
      <span className="shrink-0 text-footnote text-muted">{p.team ?? "FA"}</span>
    </Link>
  );
}

/** A pick's stored label ("2027 Round 2 (Team)") with the manager's first name in front of the original team, when
 *  the label still ends with that team's current name; otherwise the label as stored. */
function assetLabel(a: { label: string; pickTeam?: { id: string; name: string } | null }) {
  const t = a.pickTeam;
  const tail = t ? `(${t.name})` : "";
  if (!t || !t.name || !a.label.endsWith(tail)) return a.label;
  return (
    <>
      {a.label.slice(0, a.label.length - tail.length)}(<TeamName team={t} wrap />)
    </>
  );
}

function TradeCard({ card, reversal }: { card: Extract<ChatCard, { type: "trade" }>; reversal: boolean }) {
  const label = useTeamLabel();
  return (
    <div className="mt-1 overflow-hidden rounded-card bg-panel ring-1 ring-line/70">
      <div className="flex items-center justify-between gap-2 border-b border-line/70 bg-sunken/70 px-3 py-1.5">
        <span className="eyebrow inline-flex items-center gap-1.5">
          <ArrowRightLeft size={13} /> {reversal ? "Trade reversed" : "Trade"}
        </span>
        <Badge tone={STATUS_TONE[card.status] ?? "neutral"}>{card.status.toLowerCase()}</Badge>
      </div>
      <div className={cn("grid gap-px bg-line/70", card.sides.length > 1 ? "sm:grid-cols-2" : "")}>
        {card.sides.map((s) => (
          <div key={s.team.id} className="min-w-0 bg-panel px-3 py-2">
            <div className="mb-1 flex items-center gap-2">
              <TeamLogo team={s.team} size={20} />
              <Link href={`/teams/${s.team.id}`} className="truncate text-callout font-semibold hover:underline" title={label(s.team)}>
                <TeamName team={s.team} wrap />
              </Link>
              <span className="shrink-0 text-footnote text-muted">{reversal ? "gets back" : "gets"}</span>
            </div>
            {s.received.length === 0 ? (
              <div className="text-footnote text-muted">Nothing</div>
            ) : (
              <ul className="space-y-0.5">
                {s.received.map((a, i) => (
                  <li key={i} className="min-w-0">
                    {a.player ? <PlayerChip p={a.player} /> : <span className="text-footnote font-medium">{assetLabel(a)}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      <Link
        href={card.url}
        className="flex min-h-10 items-center border-t border-line/70 px-3 text-footnote font-semibold text-brand-600 hover:bg-sunken dark:text-brand-400"
      >
        Trade details →
      </Link>
    </div>
  );
}

function TransactionCard({ card, body }: { card: Extract<ChatCard, { type: "transaction" }>; body: string }) {
  const label = useTeamLabel();
  return (
    <div className="mt-1 rounded-card bg-panel px-3 py-2 ring-1 ring-line/70">
      {card.team && (
        <div className="mb-1 flex items-center gap-2">
          <TeamLogo team={card.team} size={20} />
          <Link href={`/teams/${card.team.id}`} className="truncate text-callout font-semibold hover:underline" title={label(card.team)}>
            <TeamName team={card.team} wrap />
          </Link>
          {card.txType && <Badge>{card.txType.replace(/_/g, " ").toLowerCase()}</Badge>}
        </div>
      )}
      <div className="space-y-0.5">
        {card.added && (
          <div className="flex min-w-0 items-center gap-1.5">
            <PlusCircle size={14} className="shrink-0 text-win" aria-label="Added" />
            <PlayerChip p={card.added} />
          </div>
        )}
        {card.dropped && (
          <div className="flex min-w-0 items-center gap-1.5">
            <MinusCircle size={14} className="shrink-0 text-loss" aria-label="Dropped" />
            <PlayerChip p={card.dropped} />
          </div>
        )}
      </div>
      <p className="mt-1 text-footnote text-muted">{body}</p>
    </div>
  );
}

function ScoreCard({ card, body }: { card: Extract<ChatCard, { type: "score" }>; body: string }) {
  return (
    <div className="mt-1 flex items-start gap-2 rounded-card bg-panel px-3 py-2 ring-1 ring-line/70">
      <Zap size={16} className="mt-1 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {card.player && <PlayerChip p={card.player} />}
          {card.points !== null && <span className="numeral text-headline text-win">+{fmtPts(card.points, 1)}</span>}
        </div>
        <p className="text-footnote text-muted">{body}</p>
        {card.team && (
          <div className="mt-1 flex items-center gap-1.5 text-footnote">
            <TeamLogo team={card.team} size={16} /> <TeamName team={card.team} className="font-medium" />
          </div>
        )}
      </div>
    </div>
  );
}

/** Body of a non-USER message. */
export function SystemMessageBody({ msg }: { msg: ChatMessageDTO }) {
  const card = msg.card;
  const url = typeof msg.data?.url === "string" && /^\/(?!\/)/.test(msg.data.url) ? (msg.data.url as string) : null;
  if (card?.type === "trade") return <TradeCard card={card} reversal={/^trade reversed/i.test(msg.body)} />;
  if (card?.type === "transaction") return <TransactionCard card={card} body={msg.body} />;
  if (card?.type === "score") return <ScoreCard card={card} body={msg.body} />;
  return (
    <div className="mt-0.5 flex items-start gap-2 rounded-card bg-sunken px-3 py-2 text-callout sm:text-sm">
      <Megaphone size={16} className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden />
      <div className="min-w-0">
        <span className="whitespace-pre-wrap break-words">{msg.body}</span>
        {url && (
          <Link href={url} className="ml-1 inline-flex min-h-6 items-center text-footnote font-semibold text-brand-600 hover:underline dark:text-brand-400">
            Open →
          </Link>
        )}
      </div>
    </div>
  );
}
