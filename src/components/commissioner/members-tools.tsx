"use client";
// Client widgets for /commissioner/members: invite form, invite row actions, team edit / owner tools.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Loader2, Mail, Pencil, Plus, RefreshCw, Settings2, Trash2, UserCog, UserMinus, UserPlus } from "lucide-react";
import { Alert, buttonClass, ButtonCard, ButtonStack, TeamLogo, TeamName } from "@/components/ui/core";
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
type ResetResult = { link: string; expiresLabel: string; copied: boolean };

/** Creates a member's one-time reset link (the clipboard write starts inside the tap; see ResetLinkButton). */
function useResetLink(memberId: string, name: string) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const run = async (): Promise<boolean> => {
    if (pending) return false;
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
        return false;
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
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  };
  return { pending, result, run, clear: () => setResult(null) };
}

/** The reset link sheet's body: who to send it to, the link and a Copy button. */
function ResetLinkBody({ name, result }: { name: string; result: ResetResult }) {
  return (
    <div className="space-y-3 text-callout">
      <p>
        Text this link to <b>{name}</b>. It works once and expires {result.expiresLabel}. Their password doesn&apos;t change until they pick a new one.
      </p>
      <code className="block break-all rounded-tile bg-sunken px-3 py-2 font-mono text-footnote text-ink" data-testid="reset-link">
        {result.link}
      </code>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={result.link} label="Copy Link" />
        <span className={cn("inline-flex items-center gap-1 text-footnote", result.copied ? "text-win" : "text-muted")}>
          {result.copied ? (
            <>
              <Check size={13} aria-hidden /> Copied to your clipboard
            </>
          ) : (
            "Tap Copy Link, then paste it in a text"
          )}
        </span>
      </div>
    </div>
  );
}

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
  const { pending, result, run, clear } = useResetLink(memberId, name);
  if (blocked) {
    // aria-disabled rather than disabled, so a tap on a phone (no hover title) still says why
    return (
      <button
        type="button"
        aria-disabled="true"
        className={buttonClass("secondary", size, cn("cursor-not-allowed opacity-dim", className))}
        onClick={() => toast.info(blocked)}
        aria-label={`Password reset link for ${name} unavailable: ${blocked}`}
        title={blocked}
      >
        <KeyRound size={13} /> Reset Link
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        className={buttonClass("secondary", size, className)}
        disabled={pending}
        onClick={() => void run()}
        aria-label={`Copy password reset link for ${name}`}
        title="Copy a one-time password reset link to send them"
      >
        {pending ? <Loader2 size={13} className="animate-spin" /> : <KeyRound size={13} />} Reset Link
      </button>
      <Modal
        open={!!result}
        onClose={clear}
        title="Password Reset Link"
        size="sm"
        footer={
          <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4")} onClick={clear}>
            Done
          </button>
        }
      >
        {result && <ResetLinkBody name={name} result={result} />}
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
        <label className="flex min-h-11 items-center gap-2 text-callout">
          <input type="checkbox" className="h-4 w-4 accent-accent" checked={send} onChange={(e) => setSend(e.target.checked)} disabled={!email} />
          Email the invite link
        </label>
        <button type="submit" className={buttonClass("primary", "md", "w-full sm:w-auto")} disabled={pending}>
          {pending ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />} Create Invite
        </button>
      </div>
      {!openTeams.length && <p className="text-footnote text-warn">Every team has a manager. Invites only work once a team is unclaimed (use Replace Manager on a team).</p>}
      {created && (
        <Alert tone="success">
          <div className="font-semibold">Invite {created.code} is ready</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-panel px-1.5 py-0.5 font-mono text-footnote">{created.link}</code>
            <CopyButton text={created.link} label="Copy Link" />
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
      <RefreshCw size={12} className={pending ? "animate-spin" : undefined} /> New Code
    </button>
  );
}

export function RoleSelect({ memberId, role, disabled }: { memberId: string; role: string; disabled?: boolean }) {
  const { pending, run } = useAction();
  if (role === "COMMISSIONER") return <span className="text-footnote font-semibold text-ink">Commissioner</span>;
  return (
    <select
      aria-label="Role"
      className="input w-auto py-1"
      value={role}
      disabled={disabled || pending}
      onChange={(e) => run(() => changeMemberRole({ memberId, role: e.target.value as "MANAGER" | "CO_COMMISSIONER" }))}
    >
      <option value="MANAGER">Manager</option>
      <option value="CO_COMMISSIONER">Co-Commissioner</option>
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
        // a 32px pill (24 from sm) whose tap area grows to 44 (HIT_44)
        "relative inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 font-voice text-label font-demi uppercase tracking-label ring-1 ring-inset after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] sm:min-h-6",
        paid ? "bg-win/10 text-win ring-win/25" : "bg-sunken text-muted ring-line hover:text-ink",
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
  variant = "buttons",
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
  /** "buttons": every action as a button (the phone rows); "sheet": one Manage button that opens them in a sheet (the
   * desktop table, where a row of five buttons was cut off at 768) */
  variant?: "buttons" | "sheet";
}) {
  const { pending, run } = useAction();
  const [modal, setModal] = useState<null | "manage" | "edit" | "assign" | "replace" | "reset">(null);
  const [form, setForm] = useState({ name: team.name, abbrev: team.abbrev, primaryColor: team.primaryColor, secondaryColor: team.secondaryColor, division: team.division ?? "", motto: team.motto ?? "" });
  const [assignTo, setAssignTo] = useState(teamless[0]?.id ?? "");
  const [replace, setReplace] = useState({ email: "", removeFromLeague: true, sendEmail: true });
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const protectedMember = member?.role === "COMMISSIONER" || isSelf;
  const [managerName, setManagerName] = useState(member?.name ?? "");
  // only a commissioner with full powers renames the commissioner (the server checks too)
  const canRename = !!member && (canFull || isSelf || member.role !== "COMMISSIONER");
  // Assign hands the team to a member without one (a claimed team too: its manager stays without a team), so it
  // shows only while such members exist
  const canAssign = canFull && teamless.length > 0;
  const canReplace = canFull && !protectedMember;
  const canRemove = canFull && !!member && !protectedMember;
  const reset = useResetLink(member?.id ?? "", member?.name ?? "");
  const confirmRemove = () => !!member && window.confirm(`Remove ${member.name} from the league? ${team.name} becomes unowned (its roster, picks and history stay).`);
  // a sub-sheet opened from the Manage sheet goes back to it
  const back = variant === "sheet" ? { backLabel: "Manage", onBack: () => setModal("manage") } : {};

  return (
    <div className={cn("flex flex-wrap justify-end gap-1.5", className)}>
      {variant === "sheet" ? (
        <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("manage")} aria-label={`Manage ${team.name}`}>
          <Settings2 size={13} /> Manage
        </button>
      ) : (
        <>
          <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("edit")} aria-label={`Edit ${team.name}`}>
            <Pencil size={13} /> Edit
          </button>
          {canAssign && (
            <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("assign")} title="Give this team to a member without a team">
              <UserCog size={13} /> Assign
            </button>
          )}
          {canReplace && (
            <button type="button" className={buttonClass("secondary", size)} onClick={() => setModal("replace")}>
              <UserPlus size={13} /> Replace
            </button>
          )}
          {canFull && member && <ResetLinkButton memberId={member.id} name={member.name} size={size} blocked={member.resetBlocked} />}
          {canRemove && (
            <button type="button" className={buttonClass("ghost", size, "text-loss")} disabled={pending} onClick={() => confirmRemove() && run(() => removeMember({ memberId: member!.id }))}>
              <UserMinus size={13} /> Remove
            </button>
          )}
        </>
      )}

      {variant === "sheet" && (
        <Modal open={modal === "manage" || modal === "reset"} onClose={() => (setModal(null), reset.clear())} title={modal === "reset" ? "Password Reset Link" : <>Manage <TeamName team={team} wrap /></>} size="sm" {...(modal === "reset" ? { backLabel: "Manage", onBack: () => (reset.clear(), setModal("manage")) } : {})}>
          {modal === "reset" && reset.result && member ? (
            <ResetLinkBody name={member.name} result={reset.result} />
          ) : (
            <ButtonStack>
              <ButtonCard icon={<Pencil size={18} />} title="Edit Team" subtitle={member ? "Name, logo, colours, division, motto and the manager's name" : "Name, logo, colours, division and motto"} onClick={() => setModal("edit")} />
              {canAssign && <ButtonCard icon={<UserCog size={18} />} title="Assign to a Member" subtitle="Give this team to a member without a team" onClick={() => setModal("assign")} />}
              {canReplace && <ButtonCard icon={<UserPlus size={18} />} title="Replace Manager" subtitle="The team waits for a new manager with a fresh invite" onClick={() => setModal("replace")} />}
              {canFull && member && (
                <ButtonCard
                  icon={reset.pending ? <Loader2 size={18} className="animate-spin" /> : <KeyRound size={18} />}
                  title="Password Reset Link"
                  subtitle={member.resetBlocked ?? `A one-time link to send ${member.name}`}
                  onClick={() => {
                    if (member.resetBlocked) return void toast.info(member.resetBlocked);
                    // started inside the tap so the clipboard write is allowed
                    void reset.run().then((ok) => ok && setModal("reset"));
                  }}
                />
              )}
              {canRemove && (
                <ButtonCard
                  danger
                  icon={<UserMinus size={18} />}
                  title="Remove Manager"
                  subtitle={`${team.name} becomes unowned; its roster, picks and history stay`}
                  onClick={() => confirmRemove() && run(() => removeMember({ memberId: member!.id }), () => setModal(null))}
                />
              )}
            </ButtonStack>
          )}
        </Modal>
      )}

      <Modal
        open={modal === "edit"}
        onClose={() => setModal(null)}
        {...back}
        title={
          <>
            Edit <TeamName team={team} wrap />
          </>
        }
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4")} onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4")}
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
        {...back}
        title={
          <>
            Assign <TeamName team={team} wrap />
          </>
        }
        size="sm"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4")} onClick={() => setModal(null)}>
              Cancel
            </button>
            <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4")} disabled={pending || !assignTo} onClick={() => run(() => assignTeamOwner({ teamId: team.id, memberId: assignTo }), () => setModal(null))}>
              Assign Team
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
        {...back}
        title={`Replace ${team.name}'s Manager`}
        footer={
          inviteLink ? (
            <button type="button" className={buttonClass("primary", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4")} onClick={() => (setModal(null), setInviteLink(null))}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className={buttonClass("secondary", "lg", "sm:h-9 sm:px-4")} onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className={buttonClass("danger", "lg", "flex-1 sm:h-9 sm:flex-none sm:px-4")}
                disabled={pending}
                onClick={() =>
                  run(
                    () => replaceManager({ teamId: team.id, ...replace }),
                    (r) => setInviteLink((r as { data?: { link: string } }).data?.link ?? null),
                  )
                }
              >
                {pending && <Loader2 size={13} className="animate-spin" />} Orphan Team &amp; Create Invite
              </button>
            </>
          )
        }
      >
        {inviteLink ? (
          <div className="space-y-2 text-callout">
            <p>{team.name} is unowned and waiting for its new manager. Share this link:</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-sunken px-1.5 py-0.5 font-mono text-footnote">{inviteLink}</code>
              <CopyButton text={inviteLink} label="Copy Link" />
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-callout">
            <p className="text-muted">
              {member ? `${member.name} will no longer manage ${team.name}.` : `${team.name} has no manager.`} The roster, contracts, picks and history stay with the team. A new invite (valid 14 days) is pre-assigned to this team.
            </p>
            <label className="block">
              <span className="label">New manager&apos;s email (optional)</span>
              <input type="email" className="input" value={replace.email} maxLength={200} onChange={(e) => setReplace({ ...replace, email: e.target.value })} />
            </label>
            {member && (
              <label className="flex min-h-10 items-start gap-2 py-1">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent" checked={replace.removeFromLeague} onChange={(e) => setReplace({ ...replace, removeFromLeague: e.target.checked })} />
                Remove {member.name} from the league (otherwise they stay as a member without a team)
              </label>
            )}
            <label className="flex min-h-10 items-center gap-2">
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-accent" checked={replace.sendEmail} disabled={!replace.email} onChange={(e) => setReplace({ ...replace, sendEmail: e.target.checked })} />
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
        <span className="label">Abbreviation</span>
        <input className="input py-1.5 uppercase" value={abbrev} maxLength={4} onChange={(e) => setAbbrev(e.target.value.toUpperCase())} />
      </label>
      <button type="submit" className={buttonClass("secondary", "md")} disabled={pending || name.trim().length < 2 || abbrev.length < 2}>
        {pending ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add Team
      </button>
    </form>
  );
}
