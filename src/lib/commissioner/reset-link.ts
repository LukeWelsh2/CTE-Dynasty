// Who may create a password reset link for whom (pure + unit-tested). A reset link signs its holder in as the
// member, so it must never let a commissioner take over an account with as much power or more somewhere else.

export type Role = "COMMISSIONER" | "CO_COMMISSIONER" | "MANAGER";

export interface ResetLinkActor {
  userId: string;
  isSiteAdmin: boolean;
  /** a demo account (shared password): never gets the site admin pass */
  demo?: boolean;
  /** full commissioner powers in the active league (commissioner, or co-commissioner with full powers) */
  fullPowers: boolean;
  /** the actor's role in every league they belong to */
  roles: { leagueId: string; role: Role }[];
}

export interface ResetLinkTarget {
  userId: string;
  name: string;
  isSiteAdmin: boolean;
  /** a demo account (shared password) */
  demo?: boolean;
  /** the target's role in every league they belong to */
  roles: { leagueId: string; role: Role }[];
}

/**
 * Why the actor may not create a reset link for the target, or null when they may.
 *
 * A site admin (never a demo account: its password is shared) may create one for anyone except a commissioner or
 * co-commissioner of a league the admin isn't the commissioner of: nobody hands out a link that signs in as another
 * league's commissioner. Otherwise the actor needs full commissioner powers here, and the link must not reach further
 * than the actor's own authority: the target may be a manager here (or, for the commissioner, a co-commissioner
 * here), and any other league the target belongs to must be one the actor is the commissioner of. A manager who also
 * plays in a league the actor doesn't run is refused, because the link would sign the actor in as that manager there
 * too. A demo account (its password is shared with testers) only reaches other demo accounts: a real account in the
 * demo league (a tester, or an owner who joined with an owner link) never gets a link from one.
 *
 * resetPasswordAction runs this again when a commissioner's link is used, with both accounts as they are then: an
 * account that became a commissioner (a league import) or joined another league since is no longer reachable.
 */
export function resetLinkBlocker(actor: ResetLinkActor, target: ResetLinkTarget, leagueId: string): string | null {
  if (actor.userId === target.userId) return null;
  if (actor.demo && !target.demo) return `${target.name} has their own account, and demo accounts can't create reset links for real accounts. They can use “Forgot password” on the sign-in page.`;
  if (actor.isSiteAdmin && !actor.demo) {
    const commissions = new Set(actor.roles.filter((r) => r.role === "COMMISSIONER").map((r) => r.leagueId));
    const runs = target.roles.find((r) => r.role !== "MANAGER" && !commissions.has(r.leagueId));
    if (!runs) return null;
    return `${target.name} is ${runs.role === "COMMISSIONER" ? "the commissioner" : "a co-commissioner"} of ${runs.leagueId === leagueId ? "this league" : "a league you don't run"}. They can use “Forgot password” on the sign-in page.`;
  }
  if (!actor.fullPowers) return "Only the commissioner can create password reset links.";
  if (!target.roles.some((r) => r.leagueId === leagueId)) return `${target.name} isn't in this league.`;
  const ask = "Ask a site admin for a link, or have them use “Forgot password” on the sign-in page.";
  if (target.isSiteAdmin) return `${target.name} is a site admin. Another site admin can create a link, or they can use “Forgot password” on the sign-in page.`;
  const actorRole = new Map(actor.roles.map((r) => [r.leagueId, r.role]));
  // this league first, so its message wins over one about another league
  const roles = [...target.roles].sort((a, b) => Number(b.leagueId === leagueId) - Number(a.leagueId === leagueId));
  for (const r of roles) {
    const mine = actorRole.get(r.leagueId);
    if (r.leagueId === leagueId) {
      if (r.role === "MANAGER") continue;
      // a co-commissioner account: only the commissioner may reset it
      if (r.role === "CO_COMMISSIONER" && mine === "COMMISSIONER") continue;
      return `${target.name} is ${r.role === "COMMISSIONER" ? "the commissioner" : "a co-commissioner"}. ${ask}`;
    }
    // another league on the site: only its commissioner may hand out a link that signs in there
    if (mine === "COMMISSIONER" && r.role !== "COMMISSIONER") continue;
    return r.role === "MANAGER" ? `${target.name} is also in another league on this site that you don't run. ${ask}` : `${target.name} runs another league on this site. ${ask}`;
  }
  return null;
}
