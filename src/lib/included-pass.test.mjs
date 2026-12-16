import test from "node:test";
import assert from "node:assert/strict";
import { passWindow, holdsSpot, findIncludedPass, LEAGUE_CAP, TOURNAMENT_CAP } from "./included-pass.mjs";

test("pass window: Monday before the first game to the Wednesday after the last", () => {
  assert.deepEqual(passWindow("2026-12-19T09:00", "2026-12-20T17:00"), { start: "2026-12-14", end: "2026-12-23" }); // Sat-Sun
  assert.deepEqual(passWindow("2026-12-14T09:00"), { start: "2026-12-14", end: "2026-12-16" }); // Monday game
  assert.equal(passWindow(""), null);
});

test("first to sign in holds the spots; leaving frees one", () => {
  const m = (id, t, role = "player") => ({ id, role, joinedAt: new Date(t) });
  const team = [m("c", 0, "coach"), m("a", 1), m("b", 2), m("x", 3)];
  assert.equal(holdsSpot(team, "b", 2), true);
  assert.equal(holdsSpot(team, "x", 2), false);
  assert.equal(holdsSpot(team.filter((p) => p.id !== "a"), "x", 2), true); // a left
  assert.equal(holdsSpot(team, "newbie", 3), false); // invitee: 3 players already
  assert.equal(holdsSpot(team, "newbie", 4), true);
  assert.equal(LEAGUE_CAP, 20);
  assert.equal(TOURNAMENT_CAP, 15);
});

const fake = (data) => {
  const db = {};
  const doc = (_d, ...p) => ({ path: p.join("/") });
  const collection = (_d, ...p) => ({ path: p.join("/") });
  const getDoc = async (r) => ({ exists: () => !!data[r.path], data: () => data[r.path] });
  const getDocs = async (c) => ({
    docs: Object.keys(data).filter((k) => k.startsWith(c.path + "/") && !k.slice(c.path.length + 1).includes("/")).map((k) => ({ id: k.split("/").pop(), data: () => data[k] })),
  });
  return { db, doc, getDoc, collection, getDocs };
};

test("licensed league covers a member; unlicensed doesn't", async () => {
  const data = {
    "users/u1": { teamId: "T1" },
    "teams/T1": { ourTeamName: "Liquor Box", leagueId: "L1" },
    "teams/T1/members/u1": { role: "player", joinedAt: new Date(1) },
    "leagues/L1": { licensed: true, name: "PG Slo-pitch" },
  };
  const r = await findIncludedPass({ fb: fake(data), uid: "u1", email: "u1@x.com" });
  assert.equal(r.via, "league");
  data["leagues/L1"].licensed = false;
  assert.equal(await findIncludedPass({ fb: fake(data), uid: "u1", email: "u1@x.com" }), null);
});

test("paid tournament covers inside its window only, for the first 15, and a pending invitee", async () => {
  const data = {
    "teams/T1": { ourTeamName: "Liquor Box", registeredTournaments: [{ id: "W", name: "Winter" }] },
    "tournaments/W": { paid: true, name: "Winter Tournament", startDate: "2026-12-19", endDate: "2026-12-20" },
    "playerInvites/jen@x.com/teams/T1": { teamId: "T1", status: "pending" },
  };
  for (let i = 0; i < 14; i++) data[`teams/T1/members/p${i}`] = { role: "player", joinedAt: new Date(i + 1) };
  const fb = fake(data);
  const r = await findIncludedPass({ fb, uid: "jen", email: "Jen@x.com", today: "2026-12-18" });
  assert.equal(r && r.via, "tournament");
  assert.equal(r.until, "2026-12-23");
  assert.equal(await findIncludedPass({ fb, uid: "jen", email: "jen@x.com", today: "2026-12-24" }), null); // after window
  data["teams/T1/members/p14"] = { role: "player", joinedAt: new Date(20) }; // 15th player took the last spot
  assert.equal(await findIncludedPass({ fb: fake(data), uid: "jen", email: "jen@x.com", today: "2026-12-18" }), null);
  data["tournaments/W"].paid = false;
  delete data["teams/T1/members/p14"];
  assert.equal(await findIncludedPass({ fb: fake(data), uid: "jen", email: "jen@x.com", today: "2026-12-18" }), null);
});

import { findTournamentCoachPass } from "./included-pass.mjs";
test("tournament coach pass: manager only, marked team only, inside the window only", async () => {
  const data = {
    "tournaments/W": { paid: true, name: "Winter", coachPassTeamIds: ["T1"], startDate: "2026-12-19", endDate: "2026-12-20" },
  };
  const fb = fake(data);
  const base = { fb, uid: "m", teamId: "T1", managerUid: "m", registeredTournaments: [{ id: "W" }] };
  assert.ok(await findTournamentCoachPass({ ...base, today: "2026-12-17" }));
  assert.equal(await findTournamentCoachPass({ ...base, today: "2026-12-24" }), null);
  assert.equal(await findTournamentCoachPass({ ...base, uid: "assistant", today: "2026-12-17" }), null);
  assert.equal(await findTournamentCoachPass({ ...base, teamId: "T2", today: "2026-12-17" }), null);
});

import { tournamentWindow } from "./included-pass.mjs";
test("window comes from the sign-up dates", () => {
  assert.deepEqual(tournamentWindow({ startDate: "2026-12-19", endDate: "2026-12-20" }), { start: "2026-12-14", end: "2026-12-23" });
  assert.equal(tournamentWindow({}), null);
});
