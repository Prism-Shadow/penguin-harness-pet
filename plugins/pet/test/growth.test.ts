import { describe, expect, it } from "vitest";
import { mergePetState, type PetState } from "../src/server/pet-state.js";
import { checkinReward, checkinStatus, petGrowth } from "../src/web/growth.js";

function checkIn(state: PetState, checkInDay: string): PetState {
  return mergePetState(state, { shared: { checkInDay } });
}

function feed(state: PetState, feedPetId: string): PetState {
  return mergePetState(state, { shared: { feedPetId } });
}

describe("shared pet growth", () => {
  it("counts complete token blocks and starts each level with zero progress", () => {
    expect(petGrowth(9_999, 0)).toEqual({
      level: 1,
      total: 0,
      progress: 0,
      tokenXp: 0,
      checkinXp: 0,
    });
    expect(petGrowth(10_000, 98)).toMatchObject({ level: 1, total: 99, progress: 99 });
    expect(petGrowth(900_000, 10)).toEqual({
      level: 2,
      total: 100,
      progress: 0,
      tokenXp: 90,
      checkinXp: 10,
    });
    expect(petGrowth(2_019_999, 40)).toMatchObject({ level: 3, total: 241, progress: 41 });
    expect(petGrowth(-1, NaN)).toEqual(petGrowth(0, 0));
    expect(petGrowth(Infinity, -10)).toEqual(petGrowth(0, 0));
  });

  it("derives XP from the mining waterline regardless of retries or coin purchases", () => {
    const mined = mergePetState({}, { shared: { mineTokens: 1_250_000 } });
    const spent = mergePetState(mined, { shared: { buyFood: 1 } });
    expect(spent).toEqual({ shared: { mined: 1_250_000, coins: 0.25, food: 2 } });
    for (const mineTokens of [1_250_000, 1_000_000]) {
      const next: PetState = mergePetState(spent, { shared: { mineTokens } });
      expect(next).toEqual(spent);
      expect(petGrowth(next.shared?.mined ?? 0, 0).tokenXp).toBe(125);
    }
  });
});

describe("daily check-in", () => {
  it("uses the supplied calendar day across leap days, year boundaries and DST", () => {
    for (const [last, today] of [
      ["2024-02-28", "2024-02-29"],
      ["2024-02-29", "2024-03-01"],
      ["2026-12-31", "2027-01-01"],
      ["2026-03-08", "2026-03-09"],
      ["2026-11-01", "2026-11-02"],
    ] as const) {
      expect(checkinStatus({ last, streak: 6 }, today)).toEqual({
        checkedInToday: false,
        streak: 6,
      });
    }
    expect(checkinStatus(undefined, "2027-01-01")).toEqual({ checkedInToday: false, streak: 0 });
    expect(checkinStatus({ last: "2027-01-01", streak: 4 }, "2027-01-01")).toEqual({
      checkedInToday: true,
      streak: 4,
    });
  });

  it("ignores malformed and impossible days without persisting a command", () => {
    for (const day of ["", "2027-2-01", "2027-02-29", "2027-04-31", "2027-01-01T00:00:00Z"]) {
      expect(checkIn({}, day)).toEqual({});
    }
    expect(mergePetState({}, { shared: { checkInDay: 123 } })).toEqual({});
  });

  it("starts with one portion and ten XP and cannot repay a spent portion", () => {
    const date = "2027-01-01";
    const first = checkIn({ pets: { a: { fullness: 0 } } }, date);
    expect(first.shared).toEqual({ food: 1, checkin: { last: date, streak: 1, xp: 10 } });
    const spent = feed(first, "a");
    expect(spent.shared?.food).toBe(0);
    expect(spent.pets?.a?.fullness).toBe(20);
    expect(checkIn(spent, date)).toEqual(spent);
    expect(mergePetState(spent, { shared: { food: 1, feedPetId: "a" } })).toEqual(spent);
  });

  it("rewards each day once, including every seventh day, and rejects delayed writes", () => {
    expect([1, 6, 7, 8, 14].map(checkinReward)).toEqual([10, 10, 40, 10, 40]);
    let state: PetState = {};
    for (let day = 1; day <= 14; day++) {
      const date = `2027-01-${String(day).padStart(2, "0")}`;
      state = checkIn(state, date);
      expect(checkIn(state, date)).toEqual(state);
    }
    expect(state).toEqual({
      shared: { food: 14, checkin: { last: "2027-01-14", streak: 14, xp: 200 } },
    });
    expect(checkIn(state, "2027-01-13")).toEqual(state);
    expect(checkinStatus(state.shared?.checkin, "2027-01-16")).toEqual({
      checkedInToday: false,
      streak: 0,
    });
    expect(checkIn(state, "2027-01-16")).toEqual({
      shared: { food: 15, checkin: { last: "2027-01-16", streak: 1, xp: 210 } },
    });
  });

  it("continues a stored streak without backfilling XP or replacing current balances", () => {
    const shared = { food: 5, coins: 1.25, checkin: { last: "2026-12-31", streak: 6 } };
    expect(checkIn({ shared }, "2026-12-31")).toEqual({ shared });
    const next = mergePetState(
      { shared },
      { shared: { checkInDay: "2027-01-01", food: 1, checkin: { streak: 0 } } },
    );
    expect(next).toEqual({
      shared: { food: 6, coins: 1.25, checkin: { last: "2027-01-01", streak: 7, xp: 40 } },
    });
    expect(shared.food).toBe(5);
    expect(shared.checkin).toEqual({ last: "2026-12-31", streak: 6 });
  });
});

describe("atomic feeding", () => {
  it("spends the last portion once and updates only the requested pet", () => {
    const state = {
      shared: { food: 1, coins: 3 },
      pets: { a: { fullness: 40, mood: { bubble: "Hi" } }, b: { fullness: 60 } },
      activePetId: "b",
    };
    const after = feed(state, "a");
    expect(after).toEqual({
      shared: { food: 0, coins: 3 },
      pets: { a: { fullness: 60, mood: { bubble: "Hi", doing: "eat" } }, b: { fullness: 60 } },
      activePetId: "b",
    });
    expect(feed(after, "b")).toEqual(after);
    expect(state.shared.food).toBe(1);
    expect(state.pets.a).toEqual({ fullness: 40, mood: { bubble: "Hi" } });
  });

  it("caps fullness and never spends food on full, missing or inherited entries", () => {
    const state = { shared: { food: 3 }, pets: { a: { fullness: 94 } } };
    const after = feed(state, "a");
    expect(after.shared?.food).toBe(2);
    expect(after.pets?.a?.fullness).toBe(100);
    for (const id of ["a", "deleted", "constructor", "__proto__", ""]) {
      expect(feed(after, id)).toEqual(after);
    }
    expect(feed({ pets: { a: {} } }, "a")).toEqual({ pets: { a: {} } });
  });

  it("uses the latest purchased and rewarded portions without storing command fields", () => {
    const next = mergePetState(
      { shared: { coins: 1, food: 0 }, pets: { a: {} } },
      { shared: { feedPetId: "a", buyFood: 1, checkInDay: "2027-01-01" } },
    );
    expect(next).toEqual({
      shared: { coins: 0, food: 2, checkin: { last: "2027-01-01", streak: 1, xp: 10 } },
      pets: { a: { fullness: 100, mood: { doing: "eat" } } },
    });
  });

  it("respects deletion in the same patch and still supports direct updates", () => {
    const state = { shared: { food: 2 }, pets: { a: { fullness: 25 } } };
    expect(mergePetState(state, { shared: { feedPetId: "a" }, pets: { a: null } })).toEqual({
      shared: { food: 2 },
      pets: {},
    });
    const direct = { shared: { food: 1 }, pets: { a: { fullness: 45 } } };
    expect(mergePetState(state, direct)).toEqual(direct);
  });
});

it("carries small token increments across refreshes without overpaying", () => {
  let state: PetState = {};
  for (const mineTokens of [3500, 7000, 9999, 10000, 13000, 17000, 20000, 20000])
    state = mergePetState(state, { shared: { mineTokens } });
  expect(state.shared).toMatchObject({ mined: 20000, coins: 0.02 });
});
