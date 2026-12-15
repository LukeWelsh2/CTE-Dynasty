"use client";
// The Roster's lineup alert card (I-039): the top item of the lineup's one ordered problem list (lineupAlerts in
// @/lib/team/lineup-alert — the same list the League hub points to and the Roster tab's red dot reads) in a bordered
// card with a glyph, the problem, a sub-line and one button (Fill / Swap does the fix at once; Move opens the Move sheet;
// Find opens the free-agent search). "+N More" opens the rest of the list in place, each item with its own button.
import { useId, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import type { LineupAlert } from "@/lib/team/lineup-alert";
import { cn } from "@/lib/utils";

function AlertItem({ alert, onAction, findHref, busy, compact }: { alert: LineupAlert; onAction: (a: LineupAlert) => void; findHref: string; busy?: boolean; compact?: boolean }) {
  // must-fix in the warning tone; a watch item or a suggestion in grey
  const glyph = alert.level === "must" ? "warn" : alert.level === "watch" ? "clock" : "info";
  return (
    <div className={cn("flex items-center gap-3", compact ? "min-h-14 py-2" : "min-h-10")}>
      <Icon name={glyph} size={compact ? 16 : 18} className={cn("shrink-0", alert.level === "must" ? "text-warn" : "text-muted")} />
      <span className="min-w-0 flex-1">
        <span className="block text-headline text-ink [text-wrap:pretty]">{alert.title}</span>
        <span className="block text-footnote text-muted [text-wrap:pretty]">{alert.sub}</span>
      </span>
      {alert.action === "find" ? (
        <ButtonLink href={findHref} variant="tinted" size="sm" className="shrink-0 px-3">
          {alert.actionLabel}
        </ButtonLink>
      ) : (
        <Button variant="tinted" size="sm" className="shrink-0 px-3" disabled={busy} onClick={() => onAction(alert)}>
          {alert.actionLabel}
        </Button>
      )}
    </div>
  );
}

export function LineupAlertCard({ alerts, onAction, findHref, busy }: { alerts: LineupAlert[]; onAction: (a: LineupAlert) => void; findHref: (a: LineupAlert) => string; busy?: boolean }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const top = alerts[0];
  if (!top) return null;
  const rest = alerts.slice(1);
  return (
    <div className="card px-4 py-3" role="status">
      <AlertItem alert={top} onAction={onAction} findHref={findHref(top)} busy={busy} />
      {rest.length > 0 && (
        <>
          {/* always in the DOM (hidden while closed), so the toggle's aria-controls names a real element */}
          <ul id={listId} hidden={!open} aria-label="More lineup alerts" className="mt-2 divide-y divide-line border-t border-line">
            {rest.map((a) => (
              <li key={`${a.kind}-${a.slot ?? a.playerId}`}>
                <AlertItem alert={a} onAction={onAction} findHref={findHref(a)} busy={busy} compact />
              </li>
            ))}
          </ul>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((o) => !o)}
            className="-mb-3 mt-1 flex min-h-11 w-full items-center gap-1 border-t border-line text-callout font-bold text-accent"
          >
            {open ? "Show Less" : `+${rest.length} More`}
            <Icon name="chevronDown" size={12} strokeWidth={2.25} className={cn("transition-transform duration-quick", open && "rotate-180")} />
          </button>
        </>
      )}
    </div>
  );
}
