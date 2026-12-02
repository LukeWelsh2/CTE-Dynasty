// Which team someone signing up or joining with a code takes (pure: signupAction / joinLeagueAction in
// @/lib/auth/actions).
//   invite-team  the invite names a team: that team, and only while it's still open
//   no-team      a co-commissioner invite without a team: a commissioner who manages no team in this league (the
//                site owner's own account, made from a demo commissioner's "Create your own account" link)
//   open-team    a manager invite without a team, or the league-wide code: the first open team not waiting for its
//                own invite link
export type JoinTeamPlan = { kind: "invite-team"; teamId: string } | { kind: "no-team" } | { kind: "open-team" };

export function joinTeamPlan(invite: { teamId: string | null; role: string } | null | undefined): JoinTeamPlan {
  if (invite?.teamId) return { kind: "invite-team", teamId: invite.teamId };
  if (invite?.role === "CO_COMMISSIONER") return { kind: "no-team" };
  return { kind: "open-team" };
}
