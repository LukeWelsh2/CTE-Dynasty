// Who manages a team, for display: the owner's name, else the imported league's placeholder ("Manager to invite:
// <first name>", Team.placeholderManager, set by the league import until that manager joins), else "No manager".
// Pure + client-safe.

export function placeholderLabel(t: { placeholderManager?: string | null } | null | undefined): string | null {
  const n = t?.placeholderManager?.trim();
  return n ? `Manager to invite: ${n}` : null;
}

export function managerLabel(t: { placeholderManager?: string | null } | null | undefined, owner?: { name: string } | null): string {
  return owner?.name ?? placeholderLabel(t) ?? "No manager";
}
