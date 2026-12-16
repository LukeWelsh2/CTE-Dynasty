// Touchdown alerts (src/lib/live/alerts.ts) are claimed inside the live tick but delivered after it (src/lib/background.ts):
// the tick never waits for a mail server or SMS gateway, a failed delivery is logged, and a CLI job run waits for the
// deliveries before it exits. Runs against a database stand-in and a stand-in deliverer; made-up teams and players.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Matchup } from "@prisma/client";
import type { NotifyInput } from "@/lib/notify";

type Ev = { id: string; leagueId: string; season: number; week: number; statKey: string; playerId: string; points: number; description: string; createdAt: Date; notifiedAt: Date | null; player: { id: string; fullName: string } };
let events: Ev[] = [];
const td = (id: string, playerId = "p1"): Ev => ({
  id,
  leagueId: "league-a",
  season: 2030,
  week: 14,
  statKey: "rec_td",
  playerId,
  points: 6,
  description: "A. Runner 12-yd rec TD",
  createdAt: new Date(),
  notifiedAt: null,
  player: { id: playerId, fullName: "A. Runner" },
});

// the database stand-in: @/lib/db reuses globalThis.__prisma, so it must be set before alerts.ts is imported
(globalThis as unknown as { __prisma?: unknown }).__prisma = {
  scoringEvent: {
    findMany: async () => events.filter((e) => !e.notifiedAt),
    updateMany: async (args: { where: { id: string }; data: { notifiedAt: Date } }) => {
      const e = events.find((x) => x.id === args.where.id && !x.notifiedAt);
      if (!e) return { count: 0 };
      e.notifiedAt = args.data.notifiedAt;
      return { count: 1 };
    },
  },
  leagueMember: {
    findMany: async () => [
      { userId: "u1", teamId: "t1", user: { notificationPrefs: null } },
      { userId: "u2", teamId: "t2", user: { notificationPrefs: null } },
      { userId: "u3", teamId: "t3", user: { notificationPrefs: null } },
    ],
  },
  team: {
    findMany: async () => [
      { id: "t1", name: "Team One", ownerId: "u1" },
      { id: "t2", name: "Team Two", ownerId: "u2" },
      { id: "t3", name: "Team Three", ownerId: "u3" },
    ],
  },
  rosterSpot: { findMany: async () => [{ playerId: "p1", teamId: "t1" }] },
  lineupSlot: { findMany: async () => [{ teamId: "t1", playerId: "p1" }] },
};

const matchups = [{ id: "m1", homeTeamId: "t1", awayTeamId: "t2", homeScore: 50.5, awayScore: 40.25 }] as unknown as Matchup[];
const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open };
};

test("the tick claims a touchdown and returns while its alert is still being delivered", async () => {
  const { sendPendingTouchdownAlerts } = await import("@/lib/live/alerts");
  const { pendingCount, settle } = await import("@/lib/background");
  const { DEFAULT_SETTINGS } = await import("@/lib/settings/schema");
  events = [td("ev1")];
  const delivered: NotifyInput[] = [];
  const slow = gate();
  const sent = await sendPendingTouchdownAlerts({
    leagueId: "league-a",
    settings: DEFAULT_SETTINGS,
    season: 2030,
    week: 14,
    matchups,
    deliver: async (input) => {
      await slow.opened; // a mail server taking its time
      delivered.push(input);
    },
  });
  assert.equal(sent, 1);
  assert.ok(events[0].notifiedAt, "claimed inside the tick");
  assert.equal(delivered.length, 0, "not delivered yet");
  assert.equal(pendingCount(), 1);

  slow.open();
  assert.equal(await settle(), true);
  assert.equal(pendingCount(), 0);
  assert.equal(delivered.length, 1);
  assert.deepEqual(delivered[0].userIds.sort(), ["u1", "u2"], "both managers of the matchup (the default scope)");
  assert.equal(delivered[0].type, "TOUCHDOWN");
  assert.equal(delivered[0].url, "/scoring/m1");

  // claimed once: the next tick sends nothing
  const again = await sendPendingTouchdownAlerts({ leagueId: "league-a", settings: DEFAULT_SETTINGS, season: 2030, week: 14, matchups, deliver: async (i) => void delivered.push(i) });
  assert.equal(again, 0);
  await settle();
  assert.equal(delivered.length, 1);
});

test("a failed delivery is logged, never thrown into the tick", async () => {
  const { sendPendingTouchdownAlerts } = await import("@/lib/live/alerts");
  const { pendingCount, settle } = await import("@/lib/background");
  const { DEFAULT_SETTINGS } = await import("@/lib/settings/schema");
  events = [td("ev2"), td("ev3")];
  const errors: string[] = [];
  const error = console.error;
  console.error = (...args: unknown[]) => void errors.push(args.join(" "));
  try {
    let calls = 0;
    const sent = await sendPendingTouchdownAlerts({
      leagueId: "league-a",
      settings: DEFAULT_SETTINGS,
      season: 2030,
      week: 14,
      matchups,
      deliver: (input) => {
        calls++;
        if (calls === 1) throw new Error("SMTP connection refused"); // thrown at once
        return Promise.reject(new Error(`SMS gateway 500 for ${input.userIds.length} users`)); // or later
      },
    });
    assert.equal(sent, 2);
    assert.equal(await settle(), true);
    assert.equal(pendingCount(), 0);
  } finally {
    console.error = error;
  }
  assert.deepEqual(errors, ["[touchdown alert] SMTP connection refused", "[touchdown alert] SMS gateway 500 for 2 users"]);
});

test("settle waits for work started while it waits, and gives up after its timeout", async () => {
  const { track, pendingCount, settle } = await import("@/lib/background");
  const first = gate();
  const second = gate();
  const done: string[] = [];
  track("test", async () => {
    await first.opened;
    done.push("first");
    track("test", async () => {
      await second.opened;
      done.push("second");
    });
  });
  assert.equal(await settle(20), false, "still pending after 20 ms");
  first.open();
  setTimeout(() => second.open(), 10);
  assert.equal(await settle(), true);
  assert.deepEqual(done, ["first", "second"]);
  assert.equal(pendingCount(), 0);
});
