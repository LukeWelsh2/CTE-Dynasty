"use client";
// The Roster's lineup alert card (prototype `alertFor` / `.alert-card`): one problem at a time — an empty spot, a
// starter on bye, a starter Out or Doubtful, or a bench player who can move to IR — in a bordered card with a warning
// glyph, the problem, a sub-line and one button (Fill / Swap does the fix at once; Move opens the Move sheet; Find
// opens the free-agent search). The rule is lineupAlert (@/lib/team/lineup-alert), the same one behind the Roster
// tab's red dot.
import { Button, ButtonLink } from "@/components/ui/core";
import { Icon } from "@/components/ui/icons";
import type { LineupAlert } from "@/lib/team/lineup-alert";

export function LineupAlertCard({ alert, onAction, findHref, busy }: { alert: LineupAlert; onAction: (a: LineupAlert) => void; findHref: string; busy?: boolean }) {
  return (
    <div className="card flex min-h-16 items-center gap-3 px-4 py-3" role="status">
      <Icon name="warn" size={18} className="shrink-0 text-warn" />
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
