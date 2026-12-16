// "Invite Links" for an imported league: one link per team with its role (co-commissioner for the file's other
// commissioners, manager otherwise) and a copy button. Uses the league's Invite rows and the public base URL. A ruled
// section (Panel variant="bar", "N of M Joined" at the right) over flat rows, like the other sections of the import
// pages; "Copy All Links" closes the list when more than one link is open.
import { db } from "@/lib/db";
import { appBaseUrl } from "@/lib/site";
import { Badge, BarTotal, Panel, TeamLogo } from "@/components/ui/core";
import { CopyButton } from "@/components/commissioner/members-tools";
import { placeholderLabel } from "@/lib/manager-label";

export async function InviteLinksPanel({ leagueId, id }: { leagueId: string; id?: string }) {
  const [teams, invites, members] = await Promise.all([
    db.team.findMany({ where: { leagueId }, orderBy: { createdAt: "asc" } }),
    db.invite.findMany({ where: { leagueId, teamId: { not: null } }, orderBy: { createdAt: "desc" } }),
    db.leagueMember.findMany({ where: { leagueId }, include: { user: { select: { name: true } } } }),
  ]);
  const base = appBaseUrl();
  const now = Date.now();
  const memberOf = new Map(members.filter((m) => m.teamId).map((m) => [m.teamId!, m]));
  const linkFor = (code: string) => `${base}/signup?code=${encodeURIComponent(code)}`;
  const rows = teams.map((t) => {
    const m = memberOf.get(t.id);
    const open = invites.find((i) => i.teamId === t.id && !i.usedAt && (!i.expiresAt || i.expiresAt.getTime() > now));
    return { t, m, open };
  });
  const openRows = rows.filter((r) => !r.m && r.open);
  const all = openRows.map((r) => `${r.t.name} (${r.t.placeholderManager ?? "manager"}): ${linkFor(r.open!.code)}`).join("\n");
  const joined = rows.filter((r) => r.m).length;
  return (
    <Panel
      variant="bar"
      id={id}
      title="Invite Links"
      actions={<BarTotal label="Joined" value={`${joined} of ${teams.length}`} />}
      subtitle="One link per team"
      info={
        <p>
          Send each manager their team&apos;s link. Signing up with it claims that team; someone who already has an account taps &quot;Sign in and join&quot;. Co-commissioner links give full commissioner
          powers. Links don&apos;t expire; revoke or replace one in Members.
        </p>
      }
    >
      <ul className="divide-y divide-line">
        {rows.map(({ t, m, open }) => {
          const role = m?.role ?? open?.role ?? "MANAGER";
          return (
            <li key={t.id} className="flex min-h-[60px] items-center gap-3 py-2">
              <TeamLogo team={t} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-headline text-ink">{t.name}</span>
                <span className="block truncate text-footnote text-muted" title={open && !m ? `Invite code ${open.code}` : undefined}>
                  {role !== "MANAGER" && <span className="font-semibold text-ink">{role === "COMMISSIONER" ? "Commissioner" : "Co-commish"} · </span>}
                  {m ? m.user.name : (placeholderLabel(t) ?? "No manager")}
                </span>
              </span>
              {m ? (
                <Badge variant="status" tone="win">
                  Joined
                </Badge>
              ) : open ? (
                <CopyButton text={linkFor(open.code)} label="Copy Link" />
              ) : (
                <Badge variant="status" tone="warn">
                  No Link
                </Badge>
              )}
            </li>
          );
        })}
      </ul>
      {openRows.length > 1 && (
        <div className="flex justify-end border-t border-line pt-3">
          <CopyButton text={all} label="Copy All Links" />
        </div>
      )}
    </Panel>
  );
}
