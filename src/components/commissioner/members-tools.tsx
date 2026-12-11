"use client";
// Client widgets for /commissioner/members: invite form, invite row actions, team edit / owner tools.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Loader2, Mail, Pencil, Plus, RefreshCw, Trash2, UserCog, UserMinus, UserPlus } from "lucide-react";
import { Alert, buttonClass, TeamLogo, TeamName } from "@/components/ui/core";
import { Modal } from "@/components/ui/client";
import { ImageUpload } from "@/components/community/image-upload";
import { useTeamLabel } from "@/components/ui/manager-names";
import { cn } from "@/lib/utils";
import {
  addExpansionTeam,
  assignTeamOwner,
  changeMemberRole,
  createInvite,
  createResetLink,
  removeMember,
  replaceManager,
  resendInvite,
  resetLeagueInviteCode,
  revokeInvite,
  updateMemberName,
  updateTeam,
} from "@/lib/commissioner/members-actions";
import { setDuesPaid } from "@/lib/commissioner/settings-actions";

type Result = { ok: boolean; error?: string; message?: string };

function useAction() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (fn: () => Promise<Result>, after?: (r: Result) => void) =>
    start(async () => {
      try {
        const r = await fn();
        if (!r.ok) toast.error(r.error ?? "Something went wrong");
        else {
          if (r.message) toast.success(r.message);
          after?.(r);
          router.refresh();
        }
      } catch (e) {
        toast.error((e as Error).message);
      }
    });
  return { pending, run };
}

export function CopyButton({ text, label = "Copy", className, size = "sm" }: { text: string; label?: string; className?: string; size?: "xs" | "sm" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={cn(buttonClass("secondary", size), className)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("Couldn't copy — select the text instead.");
        }
      }}
      aria-label={`${label}: ${text}`}
    >
      {done ? <Check size={12} /> : <Copy size={12} />} {done ? "Copied" : label}
    </button>
  );
}

/**
 * "Copy password reset link" for a member: creates a one-time link (same tokens as Forgot password), copies it and
 * shows it in a sheet with a Copy button. The clipboard write starts inside the tap (a ClipboardItem whose text is
 * still loading) so Safari allows it; if the browser refuses, the sheet's Copy button does it.
 */
export function ResetLinkButton({
  memberId,
  name,
  size = "xs",
  className,
  blocked,
}: {
  memberId: string;
  name: string;
  size?: "xs" | "sm";
  className?: string;
  /** why the server would refuse (worked out per row on the server): the button looks disabled and tapping it explains */
  blocked?: string | null;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ link: string; expiresLabel: string; copied: boolean } | null>(null);
  if (blocked) {
    // aria-disabled rather than disabled, so a tap on a phone (no hover title) still says why
    return (
      <button
        type="button"
        aria-disabled="true"
        className={buttonClass("secondary", size, cn("cursor-not-allowed opacity-50", className))}
        onClick={() => toast.info(blocked)}
        aria-label={`Password reset link for ${name} unavailable: ${blocked}`}
        title={blocked}
      >
        <KeyRound size={13} /> Reset link
      </button>
    );
  }
  const run = async () => {
    if (pending) return;
    setPending(true);
    const req = createResetLink({ memberId });
    let early: Promise<boolean> | null = null;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = req.then((r) => {
          if (!r.ok || !r.data) throw new Error("no link");
          return new Blob([r.data.link], { type: "text/plain" });
        });
        early = navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]).then(
          () => true,
          () => false,
        );
      }
    } catch {
      early = null;
    }
    try {
      const r = await req;
      if (!r.ok || !r.data) {
        toast.error(r.ok ? "Couldn't create the link." : r.error);
        return;
      }
      let copied = early ? await early : false;
      if (!copied) {
        try {
          await navigator.clipboard.writeText(r.data.link);
          copied = true;
        } catch {}
      }
      setResult({ link: r.data.link, expiresLabel: r.data.expiresLabel, copied });
      if (copied) toast.success(`Reset link for ${name} copied`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className={buttonClass("secondary", size, className)}
        disabled={pending}
        onClick={run}
        aria-label={`Copy password reset link for ${name}`}
        title="Copy a one-time password reset link to send them"
      >
        {pending ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />} Reset link
      </button>
      <Modal
        open={!!result}
        onClose={() => setResult(null)}
        title="Password reset link"
        size="sm"
        footer={
          <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4 sm:text-sm")} onClick={() => setResult(null)}>
            Done
          </button>
        }
      >
        {result && (
          <div className="space-y-3 text-callout sm:text-sm">
            <p>
              Text this link to <b>{name}</b>. It works once and expires {result.expiresLabel}. Their password doesn&apos;t change until they pick a new one.
            </p>
            <code className="block break-all rounded-lg bg-sunken px-3 py-2 font-mono text-footnote text-ink" data-testid="reset-link">
              {result.link}
            </code>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton text={result.link} label="Copy link" />
              <span className={cn("inline-flex items-center gap-1 text-footnote", result.copied ? "text-win" : "text-muted")}>
                {result.copied ? (
                  <>
                    <Check size={13} aria-hidden /> Copied to your clipboard
                  </>
                ) : (
                  "Tap Copy link, then paste it in a text"
                )}
              </span>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

export function InviteForm({ openTeams, canInviteCo }: { openTeams: { id: string; name: string }[]; canInviteCo: boolean }) {
  const { pending, run } = useAction();
  const teamLabel = useTeamLabel();
  const [email, setEmail] = useState("");
  const [teamId, setTeamId] = useState(openTeams[0]?.id ?? "");
  const [role, setRole] = useState<"MANAGER" | "CO_COMMISSIONER">("MANAGER");
  const [expiresDays, setExpires] = useState(14);
  const [send, setSend] = useState(true);
  const [created, setCreated] = useState<{ code: string; link: string } | null>(null);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => createInvite({ email, teamId, role, expiresDays, sendEmail: send }),
          (r) => {
            const data = (r as { data?: { code: string; link: string } }).data;
            if (data) setCreated(data);
            setEmail("");
          },
        );
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 block sm:col-span-1">
          <span className="label">Email (optional)</span>
          <input type="email" className="input py-1.5" placeholder="new.manager@example.com" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
        </label>
        <label className="col-span-2 block sm:col-span-1">
          <span className="label">Team</span>
          <select className="input py-1.5" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            <option value="">First unclaimed team</option>
            {openTeams.map((t) => (
              <option key={t.id} value={t.id}>
                {teamLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">Role</span>
          <select className="input py-1.5" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="MANAGER">Manager</option>
            {canInviteCo && <option value="CO_COMMISSIONER">Co-commissioner</option>}
          </select>
        </label>
        <label className="block">
          <span className="label">Expires</span>
          <select className="input py-1.5" value={expiresDays} onChange={(e) => setExpires(Number(e.target.value))}>
            <option value={3}>In 3 days</option>
            <option value={7}>In 7 days</option>
            <option value={14}>In 14 days</option>
            <option value={30}>In 30 days</option>
            <option value={0}>Never</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-10 items-center gap-2 text-callout sm:text-sm">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={send} onChange={(e) => setSend(e.target.checked)} disabled={!email} />
          Email the invite link
        </label>
        <button type="submit" className={buttonClass("primary", "md", "w-full sm:w-auto")} disabled={pending}>
          {pending ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} Create invite
        </button>
      </div>
      {!openTeams.length && <p className="text-footnote text-amber-800 dark:text-amber-300">Every team has a manager. Invites only work once a team is unclaimed (use Replace on a team).</p>}
      {created && (
        <Alert tone="success">
          <div className="font-semibold">Invite {created.code} is ready</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-panel px-1.5 py-0.5 text-footnote">{created.link}</code>
            <CopyButton text={created.link} label="Copy link" />
          </div>
        </Alert>
      )}
    </form>
  );
}

export function InviteRowActions({ inviteId, link, hasEmail, usable, revocable, size = "xs", className }: { inviteId: string; link: string; hasEmail: boolean; usable: boolean; revocable: boolean; size?: "xs" | "sm"; className?: string }) {
  const { pending, run } = useAction();
  return (
    <div className={cn("flex flex-wrap justify-end gap-1.5", className)}>
      {usable && <CopyButton text={link} label="Link" size={size} />}
      {usable && hasEmail && (
        <button type="button" className={buttonClass("secondary", size)} disabled={pending} onClick={() => run(() => resendInvite({ inviteId }))}>
          <Mail size={13} /> Resend
        </button>
      )}
      {revocable && (
        <button type="button" className={buttonClass("ghost", size, "text-loss")} disabled={pending} onClick={() => window.confirm("Revoke this invite? The link will stop working.") && run(() => revokeInvite({ inviteId }))}>
          <Trash2 size={13} /> Revoke
        </button>
      )}
    </div>
  );
}

export function LeagueCodeReset() {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      className={buttonClass("secondary", "sm")}
      disabled={pending}
      onClick={() => window.confirm("Generate a new league code? The old code stops working immediately (personal invites are unaffected).") && run(() => resetLeagueInviteCode())}
    >
      <RefreshCw size={12} className={pending ? "animate-spin" : undefined} /> New code
    </button>
  );
}

export function RoleSelect({ memberId, role, disabled }: { memberId: string; role: string; disabled?: boolean }) {
  const { pending, run } = useAction();
  if (role === "COMMISSIONER") return <span className="text-footnote font-semibold text-ink">Commissioner</span>;
  return (
    <select
      aria-label="Role"
      className="input w-auto py-1 sm:text-xs"
      value={role}
      disabled={disabled || pending}
      onChange={(e) => run(() => changeMemberRole({ memberId, role: e.target.value as "MANAGER" | "CO_COMMISSIONER" }))}
    >
      <option value="MANAGER">Manager</option>
      <option value="CO_COMMISSIONER">Co-commish</option>
    </select>
  );
}

export function DuesToggle({ teamId, paid, teamName }: { teamId: string; paid: boolean; teamName: string }) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      aria-pressed={paid}
      aria-label={`${teamName} dues ${paid ? "paid" : "unpaid"}`}
      disabled={pending}
      onClick={() => run(() => setDuesPaid({ teamId, paid: !paid }))}
      className={cn(
        "inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-footnote font-semibold uppercase tracking-[0.04em] ring-1 ring-inset sm:min-h-6",
        paid ? "bg-green-500/10 text-green-700 ring-green-600/20 dark:bg-green-400/15 dark:text-green-300 dark:ring-green-400/20" : "bg-sunken text-muted ring-line hover:text-ink",
      )}
    >
      {pending ? <Loader2 size={11} className="animate-spin" /> : paid ? <Check size={11} /> : null}
      {paid ? "Paid" : "Unpaid"}
    </button>
  );
}

interface TeamInfo {
  id: string;
  name: string;
  abbrev: string;
  primaryColor: string;
  secondaryColor: string;
  division: string | null;
  motto: string | null;
  /** uploaded logo, which is also the manager's profile photo (one image) */
  logoUrl: string | null;
}

export function TeamActions({
  team,
  member,
  teamless,
  divisions,
  canFull,
  isSelf,
  size = "xs",
  className,
}: {
  team: TeamInfo;
  member: { id: string; name: string; role: string; /** why a reset link can't be created for them (null = it can) */ resetBlocked?: string | null } | null;
  teamless: { id: string; name: string }[];
  divisions: { id: string; name: string }[];
  canFull: boolean;
  isSelf: boolean;
  /** "sm" in the phone list (finger-sized), "xs" in the desktop table */
  size?: "xs" | "sm";
  className?: string;
}) {
  const { pending, run } = useAction();
  const [modal, setModal] = useState<null | "edit" | "assign" | "replace">(null);
  const [form, setForm] = useState({ name: team.name, abbrev: team.abbrev, primaryColor: team.primaryColor, secondaryColor: team.secondaryColor, division: team.division ?? "", motto: team.motto ?? "" });
  const [assignTo, setAssignTo] = useState(teamless[0]?.id ?? "");
  const [replace, setReplace] = useState({ email: "", removeFromLeague: true, sendEmail: true });
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const protectedMember = member?.role === "COMMISSIONER" || isSelf;
  const [managerName, setManagerName] = useState(member?.name ?? "");
  // only a commissioner with full powers renames the commissioner (the server checks too)
  const canRename = !!member && (canFull || isSelf || member.role !== "COMMISSIONER");

  return (
    <div className={cn("flex flex-wrap justify-end gap-1.5", className)}>
      <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("edit")} aria-label={`Edit ${team.name}`}>
        <Pencil size={13} /> Edit
      </button>
      {canFull && (
        <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("assign")} disabled={!teamless.length} title={teamless.length ? "Give this team to a member without a team" : "No members without a team"}>
          <UserCog size={13} /> Assign
        </button>
      )}
      {canFull && !protectedMember && (
        <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("replace")}>
          <UserPlus size={13} /> Replace
        </button>
      )}
      {canFull && member && <ResetLinkButton memberId={member.id} name={member.name} size={size} blocked={member.resetBlocked} />}
      {canFull && member && !protectedMember && (
        <button
          type="button"
          className={buttonClass("ghost", size, "text-loss")}
          disabled={pending}
          onClick={() => window.confirm(`Remove ${member.name} from the league? ${team.name} becomes unowned (its roster, picks and history stay).`) && run(() => removeMember({ memberId: member.id }))}
        >
          <UserMinus size={13} /> Remove
        </button>
      )}

      <Modal
        open={modal === "edit"}
        onClose={() => setModal(null)}
        title={
          <>
            Edit <TeamName team={team} wrap />
          </>
        }
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4 sm:text-sm")} onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4 sm:text-sm")}
              disabled={pending}
              onClick={() =>
                run(async () => {
                  // the manager's name first, so the team's saved message already carries their new first name
                  let renamed: Result | null = null;
                  if (member && canRename && managerName.trim() !== member.name) {
                    renamed = await updateMemberName({ memberId: member.id, name: managerName });
                    if (!renamed.ok) return renamed;
                  }
                  const r = await updateTeam({ teamId: team.id, ...form, division: form.division || null, motto: form.motto || null });
                  return r.ok && renamed && r.message === "No changes." ? renamed : r;
                }, () => setModal(null))
              }
            >
              {pending && <Loader2 size={13} className="animate-spin" />} Save
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <ImageUpload
              target={{ kind: "logo", teamId: team.id }}
              current={team.logoUrl}
              label={member ? "Logo & Manager Photo" : "Team Logo"}
              fallback={<TeamLogo team={{ name: form.name, abbrev: form.abbrev || "?", primaryColor: form.primaryColor, secondaryColor: form.secondaryColor }} size={64} />}
              size={64}
              hint={member ? `One image: the team logo and ${member.name}'s profile photo. Saves right away · up to 2 MB.` : "Saves right away · up to 2 MB."}
            />
          </div>
          {member && (
            <label className="block sm:col-span-2">
              <span className="label">Manager name</span>
              <input className="input" value={managerName} maxLength={60} autoComplete="off" disabled={!canRename} onChange={(e) => setManagerName(e.target.value)} />
              <span className="mt-1 block text-footnote text-muted">{canRename ? "Their first name shows before the team name everywhere." : "Only the commissioner can rename the commissioner."}</span>
            </label>
          )}
          <label className="block sm:col-span-2">
            <span className="label">Team name</span>
            <input className="input" value={form.name} maxLength={40} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="block">
            <span className="label">Abbreviation</span>
            <input className="input uppercase" value={form.abbrev} maxLength={4} onChange={(e) => setForm({ ...form, abbrev: e.target.value.toUpperCase() })} />
          </label>
          <label className="block">
            <span className="label">Division</span>
            <select className="input" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })}>
              <option value="">No division</option>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="label">Primary color</span>
            <span className="flex gap-2">
              <input type="color" className="h-11 w-12 shrink-0 cursor-pointer rounded-control border border-line bg-panel sm:h-9" value={form.primaryColor} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} aria-label="Primary color picker" />
              <input className="input font-mono" value={form.primaryColor} maxLength={7} onChange={(e) => setForm({ ...form, primaryColor: e.target.value })} />
            </span>
          </label>
          <label className="block">
            <span className="label">Secondary color</span>
            <span className="flex gap-2">
              <input type="color" className="h-11 w-12 shrink-0 cursor-pointer rounded-control border border-line bg-panel sm:h-9" value={form.secondaryColor} onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })} aria-label="Secondary color picker" />
              <input className="input font-mono" value={form.secondaryColor} maxLength={7} onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })} />
            </span>
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Motto</span>
            <input className="input" value={form.motto} maxLength={120} onChange={(e) => setForm({ ...form, motto: e.target.value })} />
          </label>
        </div>
      </Modal>

      <Modal
        open={modal === "assign"}
        onClose={() => setModal(null)}
        title={
          <>
            Assign <TeamName team={team} wrap />
          </>
        }
        size="sm"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4 sm:text-sm")} onClick={() => setModal(null)}>
              Cancel
            </button>
            <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4 sm:text-sm")} disabled={pending || !assignTo} onClick={() => run(() => assignTeamOwner({ teamId: team.id, memberId: assignTo }), () => setModal(null))}>
              Assign team
            </button>
          </>
        }
      >
        <label className="block">
          <span className="label">Member</span>
          <select className="input" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
            {teamless.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        {member && <p className="mt-2 text-footnote text-muted">{member.name} stays in the league without a team.</p>}
      </Modal>

      <Modal
        open={modal === "replace"}
        onClose={() => {
          setModal(null);
          setInviteLink(null);
        }}
        title={`Replace ${team.name}'s manager`}
        footer={
          inviteLink ? (
            <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4 sm:text-sm")} onClick={() => (setModal(null), setInviteLink(null))}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4 sm:text-sm")} onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={buttonClass("danger", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4 sm:text-sm")}
                disabled={pending}
                onClick={() =>
                  run(
                    () => replaceManager({ teamId: team.id, ...replace }),
                    (r) => setInviteLink((r as { data?: { link: string } }).data?.link ?? null),
                  )
                }
              >
                {pending && <Loader2 size={13} className="animate-spin" />} Orphan team &amp; create invite
              </button>
            </>
          )
        }
      >
        {inviteLink ? (
          <div className="space-y-2 text-sm">
            <p>{team.name} is unowned and waiting for its new manager. Share this link:</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-sunken px-1.5 py-0.5 text-footnote">{inviteLink}</code>
              <CopyButton text={inviteLink} label="Copy link" />
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="text-muted">
              {member ? `${member.name} will no longer manage ${team.name}.` : `${team.name} has no manager.`} The roster, contracts, picks and history stay with the team. A new invite (valid 14 days) is pre-assigned to this team.
            </p>
            <label className="block">
              <span className="label">New manager&apos;s email (optional)</span>
              <input type="email" className="input" value={replace.email} maxLength={200} onChange={(e) => setReplace({ ...replace, email: e.target.value })} />
            </label>
            {member && (
              <label className="flex min-h-10 items-start gap-2 py-1">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" checked={replace.removeFromLeague} onChange={(e) => setReplace({ ...replace, removeFromLeague: e.target.checked })} />
                Remove {member.name} from the league (otherwise they stay as a member without a team)
              </label>
            )}
            <label className="flex min-h-10 items-center gap-2">
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-brand-600" checked={replace.sendEmail} disabled={!replace.email} onChange={(e) => setReplace({ ...replace, sendEmail: e.target.checked })} />
              Email the invite
            </label>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AddTeamForm() {
  const { pending, run } = useAction();
  const [name, setName] = useState("");
  const [abbrev, setAbbrev] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addExpansionTeam({ name, abbrev }), () => (setName(""), setAbbrev("")));
      }}
    >
      <label className="block min-w-[12rem] flex-1">
        <span className="label">Team name</span>
        <input className="input py-1.5" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Expansion team" />
      </label>
      <label className="block w-24">
        <span className="label">Abbrev</span>
        <input className="input py-1.5 uppercase" value={abbrev} maxLength={4} onChange={(e) => setAbbrev(e.target.value.toUpperCase())} />
      </label>
      <button type="submit" className={buttonClass("secondary", "md")} disabled={pending || name.trim().length < 2 || abbrev.length < 2}>
        {pending ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add team
      </button>
    </form>
  );
}
