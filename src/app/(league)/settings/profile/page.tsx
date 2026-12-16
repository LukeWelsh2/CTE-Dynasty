// /settings/profile — edit my manager profile, photos, team branding and password. ?welcome=1 greets new managers.
// Main question: "How does the league see me and my team?" A reading-width page (the same frame as Alert Settings):
// kicker "Account Settings", the title, the two settings tabs under it (I-101) and a View Public Profile button; then
// one column of panels 24px apart — Photos, About You (socials collapsed), Team Branding, Password, Account. The jump
// chips show from md (on phones the page is a short stack). The email shows once, under Account (I-172).
import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, ImagePlus, PartyPopper, Shield, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { getLeagueContext } from "@/lib/league";
import { loadStandings } from "@/lib/stats/load";
import { readSocials } from "@/lib/profiles/schema";
import { Alert, Avatar, Badge, ButtonLink, PageFrame, PageHeader, Panel, StatRow } from "@/components/ui/core";
import { DetailsHashOpener } from "@/components/community/details-hash";
import { SettingsTabs } from "@/components/community/settings-tabs";
import { SectionNav } from "@/components/community/bits";
import { CoverUpload, ImageUpload } from "@/components/community/image-upload";
import { ProfileForm, type ProfileFormValues } from "@/components/community/profile-form";
import { BrandingForm } from "@/components/community/branding-form";
import { PasswordForm } from "@/components/community/password-form";
import { PAGE_TITLES } from "@/components/layout/nav-config";
import { record } from "@/lib/utils";

const PAGE = PAGE_TITLES["/settings/profile"];

export const metadata: Metadata = { title: PAGE.title };
export const dynamic = "force-dynamic";

export default async function ProfileSettingsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const sp = await searchParams;
  const ctx = await getLeagueContext();
  const [user, players, standings] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, include: { profile: true, pushSubscriptions: { select: { id: true } } } }),
    db.player.findMany({ where: { active: true, searchRank: { not: null }, position: { in: ["QB", "RB", "WR", "TE"] } }, orderBy: { searchRank: "asc" }, take: 250, select: { fullName: true } }),
    ctx.myTeam ? loadStandings(ctx.league.id, ctx.season, ctx.settings) : Promise.resolve([]),
  ]);
  const p = user.profile;
  const team = ctx.myTeam;
  const row = team ? standings.find((s) => s.team.id === team.id) : undefined;
  const teamRecord = row && row.wins + row.losses + row.ties > 0 ? record(row.wins, row.losses, row.ties) : null;
  const welcome = sp.welcome === "1";
  const displayName = p?.displayName?.trim() || user.name;

  const initial: ProfileFormValues = {
    name: user.name,
    displayName: p?.displayName ?? "",
    bio: p?.bio ?? "",
    motto: p?.motto ?? "",
    location: p?.location ?? "",
    favoriteNflTeam: p?.favoriteNflTeam ?? "",
    favoritePlayer: p?.favoritePlayer ?? "",
    yearsPlaying: p?.yearsPlaying != null ? String(p.yearsPlaying) : "",
    managerStyle: p?.managerStyle ?? "",
    timezone: user.timezone,
    phone: user.phone ?? "",
    showEmail: p?.showEmail ?? false,
    showPhone: p?.showPhone ?? false,
    socials: readSocials(p?.socials),
  };

  const checklist = [
    { done: !!user.avatarUrl, label: "Add a profile photo", href: "#photos", icon: ImagePlus },
    { done: !!(p?.bio || p?.motto), label: "Write a bio or motto", href: "#about", icon: UserRound },
    // Team defaults are #1d4ed8 / #f59e0b (prisma schema) — anything else means the manager picked colors
    { done: !!team && (!!team.logoUrl || team.primaryColor !== "#1d4ed8" || team.secondaryColor !== "#f59e0b"), label: "Brand your team", href: "#team", icon: Shield },
    { done: user.pushSubscriptions.length > 0, label: "Turn on phone alerts", href: "/settings/notifications", icon: BellRing },
  ];

  return (
    <PageFrame width="reading">
      <DetailsHashOpener />
      <PageHeader
        kicker="Account Settings"
        title={PAGE.title}
        shortTitle={PAGE.short}
        subtitle="What the league sees on your manager page"
        actions={
          <ButtonLink href={`/managers/${ctx.user.id}`} variant="secondary" size="sm">
            View Public Profile
          </ButtonLink>
        }
        nav={<SettingsTabs active="profile" />}
      />

      {welcome && (
        <Alert tone="success" className="mb-4">
          <div className="flex items-start gap-3">
            <PartyPopper size={22} className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-title-2 font-bold">Welcome to {ctx.league.name}, {displayName}!</div>
              <p className="mt-0.5 max-w-[70ch]">Set up your profile so the league knows who they&apos;re trading with, and turn on phone alerts.</p>
              <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {checklist.map((c) => (
                  <li key={c.label}>
                    <Link href={c.href} className="flex min-h-10 items-center gap-2 rounded-control bg-panel/70 px-3 py-1.5 text-headline hover:bg-panel">
                      <c.icon size={15} className="shrink-0" />
                      <span className={c.done ? "line-through opacity-70" : ""}>{c.label}</span>
                      {c.done && <Badge tone="green" className="ml-auto">Done</Badge>}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Alert>
      )}

      {/* jump chips from md; on phones the page is a short stack of panels (I-101) */}
      <SectionNav
        className="max-md:hidden"
        items={[
          { id: "photos", label: "Photos" },
          { id: "about", label: "About You" },
          { id: "socials", label: "Socials" },
          { id: "team", label: "Team Branding" },
          { id: "password", label: "Password" },
        ]}
      />

      <div className="space-y-6">
        {/* the photo-is-the-logo note (and the monogram fallback, FF-11) shows once, under the photo (I-172) */}
        <Panel
          id="photos"
          title="Photos"
          className="scroll-mt-16"
          info={<p>Your photo appears in chat, standings and the scoreboard; the cover on your manager page. PNG, JPEG, WebP or GIF up to 2 MB — wide images (about 3:1) work best for the cover.</p>}
        >
          <CoverUpload current={p?.coverUrl ?? null} fallbackStyle={{}} />
          <div className="relative -mt-12 ml-3 w-fit sm:ml-4">
            <ImageUpload
              target={{ kind: "avatar" }}
              current={user.avatarUrl ?? team?.logoUrl ?? null}
              label={team ? "Photo & Team Logo" : "Profile Photo"}
              round
              size={92}
              fallback={<Avatar name={displayName} size={92} />}
              hint=""
              textClassName="pt-12"
            />
          </div>
          <p className="mt-2 text-footnote text-muted">{team ? "Your photo is also your team logo, so one upload sets both (without one, your monogram shield is used)" : "Tap your photo or the cover to change it"} · up to 2 MB.</p>
        </Panel>

        <Panel id="about" title="About You" subtitle="Shows on your manager profile" className="scroll-mt-16 overflow-visible">
          {/* keyed on the saved values (not timestamps) so a photo upload doesn't wipe unsaved edits */}
          <ProfileForm key={JSON.stringify(initial)} initial={initial} playerSuggestions={players.map((x) => x.fullName)} />
        </Panel>

        <Panel id="team" title="Team Branding" subtitle={team ? "Name and colors across the site" : undefined} className="scroll-mt-16">
          {team ? (
            <BrandingForm
              key={JSON.stringify([team.name, team.abbrev, team.motto, team.primaryColor, team.secondaryColor])}
              record={teamRecord}
              initial={{ teamId: team.id, name: team.name, abbrev: team.abbrev, motto: team.motto ?? "", primaryColor: team.primaryColor, secondaryColor: team.secondaryColor, logoUrl: team.logoUrl }}
            />
          ) : (
            <p className="text-callout text-muted">You don&apos;t manage a team in {ctx.league.name} yet. Once the commissioner assigns you a team you can set its name, colors and logo here.</p>
          )}
        </Panel>

        <Panel id="password" title="Password" className="scroll-mt-16">
          <PasswordForm />
        </Panel>

        <Panel variant="bar" title="Account">
          <div className="divide-y divide-line">
            <StatRow label="Email" value={<span className="block max-w-[200px] truncate">{user.email}</span>} />
            <StatRow label="League role" value={ctx.member.role === "COMMISSIONER" ? "Commissioner" : ctx.member.role === "CO_COMMISSIONER" ? "Co-commissioner" : "Manager"} />
            <StatRow label="Member since" value={ctx.member.joinedAt.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: ctx.settings.general.timezone })} />
            <StatRow
              label="Phone alert devices"
              value={
                <Link href="/settings/notifications#devices" className="inline-flex min-h-8 items-center text-accent hover:underline">
                  {user.pushSubscriptions.length || "None"} ›
                </Link>
              }
            />
          </div>
        </Panel>
      </div>
    </PageFrame>
  );
}
