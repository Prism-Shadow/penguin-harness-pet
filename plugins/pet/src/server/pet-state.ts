/**
 * The pet's state shape: the single canonical document (`{ shared, pets, activePetId }`) shared
 * by the CLI's `pet` commands, the web module's stage and dashboard, and the state routes. One
 * JSON document per package in the server's shared settings store
 * (key `plugin-state:@penguinharness/pet`); this module owns its shape and its merge.
 */
import { TOKENS_PER_XP, checkinReward, checkinStatus, isCheckinDay } from "../web/growth.js";

/**
 * Shared configuration and pantry state inherited across all raised pets on this server.
 */
export interface SharedPetConfig {
  /** Portions of food in the shared pantry; feeding any pet eats one. */
  food?: number;
  /** Shared coins earned from Token usage (1M tokens = 1 coin), spent in the shop. */
  coins?: number;
  /** Lifetime Tokens already turned into coins — global waterline across all pets. */
  mined?: number;
  /** Whether the one-off starter bowl was granted. */
  gift?: boolean;
  /** Shared daily check-in record. */
  checkin?: { last?: string; streak?: number; xp?: number };
  /** Default roam area inherited by pets without a per-pet override. */
  area?: string;
  /** Default chatter frequency inherited by pets without a per-pet override. */
  talk?: string;
  /** Epoch ms of the last server-side hunger decay tick (deduplicates multi-tab timers). */
  lastDecayAt?: number;
}

/**
 * Per-pet state owned by one raised companion (keyed by petId).
 */
export interface PetInstanceState {
  id?: string;
  projectId?: string;
  agentId?: string;
  name?: string;
  figureNames?: Record<string, string>;
  fullness?: number;
  /** Optional per-pet override; absent = inherit from `shared.area`. */
  area?: string;
  /** Optional per-pet override; absent = inherit from `shared.talk`. */
  talk?: string;
  /** Whether this pet is currently shown on the desktop stage (default true). */
  visible?: boolean;
  /** Saved horizontal anchor fraction (0.05..0.95) so multiple pets keep distinct spots. */
  slotX?: number;
  chatSessionId?: string;
  chatFigureKey?: string;
  figure?: { driver?: string; [key: string]: unknown };
  mood?: { doing?: string; bubble?: string | null };
}

/** Canonical pet identifier derived from a Project + Agent pair. */
export function petIdOf(projectId?: string, agentId?: string): string {
  const p = typeof projectId === "string" ? projectId.trim() : "";
  const a = typeof agentId === "string" ? agentId.trim() : "";
  if (p && a) return `${p}/${a}`;
  if (a) return a;
  return "default";
}

export interface PetState {
  /** Shared wallet, pantry, check-in, and default habits across all pets. */
  shared?: SharedPetConfig;
  /** Per-pet map keyed by petId. */
  pets?: Record<string, PetInstanceState>;
  /** Currently active/focused petId for CLI commands and dashboard defaults. */
  activePetId?: string;
}

/** Clamps a number into the fullness range; undefined when the value is not a finite number. */
function fullnessOf(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
}

const AMOUNT_CAP = 1e9;
const DEFAULT_FULLNESS = 80;
/** Minimum gap between server-side hunger decay ticks so multiple open tabs only decay once per 3-minute interval. */
const DECAY_COOLDOWN_MS = 150_000;

function amountOf(value: unknown, whole: boolean): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const n = whole ? Math.round(value) : Math.round(value * 100) / 100;
  return Math.min(AMOUNT_CAP, Math.max(0, n));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergePetEntry(stored: unknown, patch: Record<string, unknown>): Record<string, unknown> {
  const entry = { ...(isObject(stored) ? (stored as Record<string, unknown>) : {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (k === "fullness") {
      const fullness = fullnessOf(v);
      if (fullness === undefined) delete entry.fullness;
      else entry.fullness = fullness;
    } else if (k === "food" || k === "coins") {
      const amount = amountOf(v, k === "food");
      if (amount === undefined) delete entry[k];
      else entry[k] = amount;
    } else if (k === "mood" || k === "figureNames") {
      if (isObject(v)) {
        const nested = isObject(entry[k]) ? { ...(entry[k] as Record<string, unknown>) } : {};
        for (const [nk, nv] of Object.entries(v as Record<string, unknown>)) {
          if (nv === null) delete nested[nk];
          else nested[nk] = nv;
        }
        if (Object.keys(nested).length > 0) entry[k] = nested;
        else delete entry[k];
      } else if (v === null) {
        delete entry[k];
      }
    } else if (v === null) {
      delete entry[k];
    } else {
      entry[k] = v;
    }
  }
  return entry;
}

function checkIn(state: Record<string, unknown>, day: unknown): void {
  if (!isCheckinDay(day)) return;
  const shared = isObject(state.shared) ? state.shared : {};
  const previous = isObject(shared.checkin) ? shared.checkin : {};
  // A delayed request from an earlier day must never roll the reward date back.
  if (isCheckinDay(previous.last) && previous.last >= day) return;

  const streak = checkinStatus(previous, day).streak + 1;
  const xp =
    typeof previous.xp === "number" && Number.isFinite(previous.xp)
      ? Math.max(0, Math.floor(previous.xp))
      : 0;
  const food = amountOf(shared.food, true) ?? 0;
  state.shared = {
    ...shared,
    food: amountOf(food + 1, true),
    checkin: { ...previous, last: day, streak, xp: xp + checkinReward(streak) },
  };
}

function feedPet(state: Record<string, unknown>, id: unknown): void {
  const { shared, pets } = state;
  if (typeof id !== "string" || !id.trim() || !isObject(shared) || !isObject(pets)) return;
  const pet = Object.hasOwn(pets, id) ? pets[id] : undefined;
  if (!isObject(pet)) return;
  const food = amountOf(shared.food, true) ?? 0;
  const fullness = fullnessOf(pet.fullness) ?? DEFAULT_FULLNESS;
  if (food < 1 || fullness >= 100) return;

  state.shared = { ...shared, food: food - 1 };
  state.pets = {
    ...pets,
    [id]: mergePetEntry(pet, { fullness: fullness + 20, mood: { doing: "eat" } }),
  };
}

/**
 * Merges one pet-state update over the stored document: a shallow merge per facet (`shared`,
 * `pets[id]`, and unknown top-level facets), with fullness clamped to 0–100 and food/coins
 * clamped to non-negative capped amounts. `null` drops its key.
 */
export function mergePetState(
  stored: unknown,
  update: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = isObject(stored)
    ? { ...(stored as Record<string, unknown>) }
    : {};
  for (const [facet, value] of Object.entries(update)) {
    if (value === null) {
      delete out[facet];
      continue;
    }
    if (facet === "shared" && isObject(value)) {
      const { checkInDay, feedPetId, ...patchObj } = value;
      // Commands own their balances. Ignore stale snapshots sent alongside them,
      // but keep supporting direct writes when no command is present.
      if (checkInDay !== undefined || feedPetId !== undefined) {
        delete patchObj.food;
        if (checkInDay !== undefined) delete patchObj.checkin;
        if (Object.keys(patchObj).length === 0) continue;
      }
      if (
        (typeof patchObj.mineTokens === "number" && Number.isFinite(patchObj.mineTokens)) ||
        (typeof patchObj.buyFood === "number" &&
          Number.isInteger(patchObj.buyFood) &&
          patchObj.buyFood > 0)
      ) {
        // Atomic server-side wallet operations (`mineTokens`, `buyFood`) read and update the
        // latest stored balance synchronously so mining and purchases never overwrite each other.
        const { mineTokens, buyFood, ...rest } = patchObj;
        const mergedShared = mergePetEntry(out.shared, rest);
        const prevMined = typeof mergedShared.mined === "number" ? mergedShared.mined : 0;
        let coins = typeof mergedShared.coins === "number" ? mergedShared.coins : 0;
        let food = typeof mergedShared.food === "number" ? mergedShared.food : 0;

        if (
          typeof mineTokens === "number" &&
          Number.isFinite(mineTokens) &&
          mineTokens > prevMined
        ) {
          // Each whole token XP also earns one hundredth of a coin. Rounding the
          // difference instead would lose small sessions at every synchronization.
          const deltaCoins =
            (Math.floor(mineTokens / TOKENS_PER_XP) - Math.floor(prevMined / TOKENS_PER_XP)) / 100;
          coins = amountOf(coins + deltaCoins, false) ?? coins;
          mergedShared.mined = mineTokens;
          mergedShared.coins = coins;
        }
        if (
          typeof buyFood === "number" &&
          Number.isInteger(buyFood) &&
          buyFood > 0 &&
          coins >= buyFood
        ) {
          coins = amountOf(coins - buyFood, false) ?? 0;
          food = amountOf(food + buyFood * 2, true) ?? food;
          mergedShared.coins = coins;
          mergedShared.food = food;
        }
        out.shared = mergedShared;
        continue;
      }
      out.shared = mergePetEntry(out.shared, patchObj);
      continue;
    }
    if (facet === "decayFullness") {
      if (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value > 0 &&
        isObject(out.pets) &&
        Object.keys(out.pets as Record<string, unknown>).length > 0
      ) {
        const now = Date.now();
        const prevShared = isObject(out.shared) ? (out.shared as Record<string, unknown>) : {};
        const lastDecayAt =
          typeof prevShared.lastDecayAt === "number" && Number.isFinite(prevShared.lastDecayAt)
            ? prevShared.lastDecayAt
            : 0;
        if (now - lastDecayAt >= DECAY_COOLDOWN_MS) {
          const nextPets: Record<string, unknown> = { ...(out.pets as Record<string, unknown>) };
          for (const [petId, raw] of Object.entries(nextPets)) {
            if (!isObject(raw)) continue;
            const entry = { ...(raw as Record<string, unknown>) };
            const cur = typeof entry.fullness === "number" ? entry.fullness : DEFAULT_FULLNESS;
            if (cur > 0) entry.fullness = fullnessOf(cur - value) ?? 0;
            nextPets[petId] = entry;
          }
          out.pets = nextPets;
          out.shared = { ...prevShared, lastDecayAt: now };
        }
      }
      continue;
    }
    if (facet === "pets" && isObject(value)) {
      const existingPets = isObject(out.pets) ? { ...(out.pets as Record<string, unknown>) } : {};
      for (const [petId, petPatch] of Object.entries(value as Record<string, unknown>)) {
        if (petPatch === null) {
          delete existingPets[petId];
        } else if (isObject(petPatch)) {
          const hasPrev = Object.hasOwn(existingPets, petId);
          const prev = hasPrev ? existingPets[petId] : undefined;
          const merged = mergePetEntry(prev, petPatch as Record<string, unknown>);
          // Never upsert an empty stub when a null-only patch (e.g. bubble clear) races a delete.
          if (hasPrev || Object.keys(merged).length > 0) {
            existingPets[petId] = merged;
          }
        }
      }
      out.pets = existingPets;
      continue;
    }
    if (isObject(value) && isObject(out[facet])) {
      const merged = { ...(out[facet] as Record<string, unknown>) };
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === null) delete merged[k];
        else merged[k] = v;
      }
      out[facet] = merged;
      continue;
    }
    out[facet] = value;
  }
  // Resolve care against the final roster and wallet regardless of JSON key order.
  // This also lets a newly rewarded portion fund a feed in the same request.
  if (isObject(update.shared)) {
    checkIn(out, update.shared.checkInDay);
    feedPet(out, update.shared.feedPetId);
  }
  return out;
}
