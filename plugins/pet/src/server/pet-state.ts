/**
 * The pet's state shape: the shape every face of the pet shares — the CLI's `pet` commands,
 * the web module's stage and dialog, and whatever later reads it. One JSON document per
 * package in the server's shared settings store (key `plugin-state:@penguinharness/pet`);
 * this module owns its shape and its merge.
 *
 * The document is faceted, not one flat object: the PERSISTENT facet (the pet's name and its
 * fullness — what survives a restart and what `pet feed` and `pet name` write) stands beside
 * the TRANSIENT one (what the pet is doing right now, as her stage draws it), and a write
 * names its facet. The merge is shallow per facet; the facets keep each other from clobbering
 * what a concurrent face wrote.
 */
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
  checkin?: { last?: string; streak?: number };
  /** Default roam area inherited by pets without a per-pet override. */
  area?: string;
  /** Default chatter frequency inherited by pets without a per-pet override. */
  talk?: string;
}

/**
 * Per-pet state owned by one raised companion (keyed by `${projectId}/${agentId}` or `default`).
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
  /** Per-pet map keyed by petId (`${projectId}/${agentId}` or `default`). */
  pets?: Record<string, PetInstanceState>;
  /** Currently active/focused petId for legacy CLI commands. */
  activePetId?: string;
  /** The legacy persistent facet (kept in sync for backwards compatibility). */
  pet?: {
    /** The pet's name; the stage, page and CLI commands print it. */
    name?: string;
    /** Per-figure nicknames keyed by modelId or `driver[:pack]`, so each figure keeps its own name. */
    figureNames?: Record<string, string>;
    /** How fed the pet is, 0–100; feeding raises it, the stage's idle ticks lower it. */
    fullness?: number;
    /** Portions of food in the pantry; a feed eats one. Absent = none. */
    food?: number;
    /** Coins: earned from Token usage (1M tokens = 1 coin), spent on food in the shop. */
    coins?: number;
    /** Lifetime Tokens already turned into coins — the waterline the next sync measures from. */
    mined?: number;
    /** Whether the pet's one-off starter bowl was granted; true after the first run. */
    gift?: boolean;
    /** How often the pet speaks on her own: `off` | `rare` | `normal` | `chatty`. */
    talk?: string;
    /** How much of the page the pet may roam: `page` | `lower` | `dock` | `spot`. */
    area?: string;
    /** The last day she was signed in for, and how many days in a row. */
    checkin?: { last?: string; streak?: number };
    /** Project + Agent owning the pet's live conversation session. */
    projectId?: string;
    agentId?: string;
    /** Active Agent session id used by the pet's desktop speech bubble. */
    chatSessionId?: string;
    /** Persona key (`driver|modelId|pack|characterName|name`) that `chatSessionId` was started for. */
    chatFigureKey?: string;
    /**
     * The pet's figure, as her driver reads it (`src/web/contract.ts`):
     * `driver` is the package of the plugin whose web module draws her
     * (`@penguinharness/pet-live2d-cubism`, `@penguinharness/pet-live2d-coopanion`); the rest
     * is that driver's own configuration — a model pack's path, a scheme — handed over
     * verbatim, never read here.
     */
    figure?: { driver?: string; [key: string]: unknown };
  };
  /** The transient facet: what the pet is doing right now, as the stage draws it. */
  mood?: {
    /** `idle` | `walk` | `sit` | `sleep` | `eat` — the stage's animation phase. */
    doing?: string;
    /** One line the pet says in her bubble; absent = no bubble. */
    bubble?: string | null;
  };
}

/** Clamps a number into the fullness range; null when the value is not a finite number. */
function fullnessOf(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(100, Math.max(0, Math.round(value)));
}

const AMOUNT_CAP = 1e9;
const SHARED_KEYS = ["food", "coins", "mined", "gift", "checkin", "area", "talk"] as const;
const SHARED_ONLY_KEY_SET: ReadonlySet<string> = new Set([
  "food",
  "coins",
  "mined",
  "gift",
  "checkin",
]);

function amountOf(value: unknown, whole: boolean): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const n = whole ? Math.round(value) : Math.round(value * 100) / 100;
  return Math.min(AMOUNT_CAP, Math.max(0, n));
}

function isObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergePetEntry(
  stored: unknown,
  patch: Record<string, unknown>,
): Record<string, unknown> {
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
    } else if ((k === "mood" || k === "figureNames") && isObject(v) && isObject(entry[k])) {
      const nested = { ...(entry[k] as Record<string, unknown>) };
      for (const [nk, nv] of Object.entries(v as Record<string, unknown>)) {
        if (nv === null) delete nested[nk];
        else nested[nk] = nv;
      }
      entry[k] = nested;
    } else if (v === null) {
      delete entry[k];
    } else {
      entry[k] = v;
    }
  }
  return entry;
}

/**
 * Merges one pet-state update over the stored document: a shallow merge per facet, with the
 * fullness clamped into 0–100 and unknown facets kept as the update wrote them. `null` drops
 * its key.
 */
export function mergePetState(
  stored: unknown,
  update: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = isObject(stored)
    ? { ...(stored as Record<string, unknown>) }
    : {};
  // When a write introduces entries into `pets` on a legacy `{ pet, mood }` document (no
  // authoritative `pets` map yet, including non-object/array values), migrate the latest stored
  // legacy pet and shared fields once and retire top-level `pet` / `mood` before applying the
  // incoming delta so stale client snapshots can never overwrite newer server state.
  const introducingPets =
    isObject(update.pets) &&
    Object.values(update.pets as Record<string, unknown>).some((v) => isObject(v));
  if (!isObject(out.pets) && isObject(out.pet) && introducingPets) {
    const legacy = out.pet as Record<string, unknown>;
    if (update.shared !== null) {
      const existingShared = isObject(out.shared) ? (out.shared as Record<string, unknown>) : {};
      const backfill: Record<string, unknown> = {};
      for (const key of SHARED_KEYS) {
        if (legacy[key] !== undefined && existingShared[key] === undefined) {
          backfill[key] = legacy[key];
        }
      }
      if (Object.keys(backfill).length > 0) {
        out.shared = mergePetEntry(out.shared, backfill);
      }
    }
    const hasLegacyPet =
      legacy.onboarded === true ||
      Boolean(legacy.figure) ||
      (typeof legacy.name === "string" && legacy.name.trim() !== "") ||
      (typeof legacy.agentId === "string" && legacy.agentId.trim() !== "");
    if (hasLegacyPet) {
      const legacyId = petIdOf(
        typeof legacy.projectId === "string" ? legacy.projectId : undefined,
        typeof legacy.agentId === "string" ? legacy.agentId : undefined,
      );
      const migratedPet: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(legacy)) {
        if (!SHARED_ONLY_KEY_SET.has(k)) migratedPet[k] = v;
      }
      migratedPet.id = legacyId;
      migratedPet.visible = legacy.visible !== false;
      if (isObject(out.mood)) {
        migratedPet.mood = { ...(out.mood as Record<string, unknown>) };
      }
      out.pets = { [legacyId]: mergePetEntry(undefined, migratedPet) };
      out.activePetId = legacyId;
    }
    delete out.pet;
    delete out.mood;
  }
  for (const [facet, value] of Object.entries(update)) {
    if (value === null) {
      delete out[facet];
      continue;
    }
    if ((facet === "pet" || facet === "shared") && isObject(value)) {
      const patchObj = value as Record<string, unknown>;
      if (
        facet === "shared" &&
        ((typeof patchObj.mineTokens === "number" && Number.isFinite(patchObj.mineTokens)) ||
          (typeof patchObj.buyFood === "number" && Number.isInteger(patchObj.buyFood) && patchObj.buyFood > 0))
      ) {
        // Atomic server-side wallet operations (`mineTokens`, `buyFood`) read and update the
        // latest stored balance synchronously so mining and purchases never overwrite each other.
        const { mineTokens, buyFood, ...rest } = patchObj;
        const mergedShared = mergePetEntry(out.shared, rest);
        const legacyPet = isObject(out.pet) ? (out.pet as Record<string, unknown>) : {};
        const prevMined =
          typeof mergedShared.mined === "number"
            ? mergedShared.mined
            : typeof legacyPet.mined === "number"
              ? legacyPet.mined
              : 0;
        let coins =
          typeof mergedShared.coins === "number"
            ? mergedShared.coins
            : typeof legacyPet.coins === "number"
              ? legacyPet.coins
              : 0;
        let food =
          typeof mergedShared.food === "number"
            ? mergedShared.food
            : typeof legacyPet.food === "number"
              ? legacyPet.food
              : 0;

        if (typeof mineTokens === "number" && Number.isFinite(mineTokens) && mineTokens > prevMined) {
          const deltaCoins = (mineTokens - prevMined) / 1_000_000;
          coins = amountOf(coins + deltaCoins, false) ?? coins;
          mergedShared.mined = mineTokens;
          mergedShared.coins = coins;
        }
        if (typeof buyFood === "number" && Number.isInteger(buyFood) && buyFood > 0 && coins >= buyFood) {
          coins = amountOf(coins - buyFood, false) ?? 0;
          food = amountOf(food + buyFood * 2, true) ?? food;
          mergedShared.coins = coins;
          mergedShared.food = food;
        }
        if (!isObject(out.pets) && !isObject(update.pets) && isObject(out.pet)) {
          out.pet = {
            ...(out.pet as Record<string, unknown>),
            ...(mergedShared.mined !== undefined ? { mined: mergedShared.mined } : {}),
            ...(mergedShared.coins !== undefined ? { coins: mergedShared.coins } : {}),
            ...(mergedShared.food !== undefined ? { food: mergedShared.food } : {}),
          };
        }
        out.shared = mergedShared;
        continue;
      }
      out[facet] = mergePetEntry(out[facet], patchObj);
      continue;
    }
    if (facet === "pets" && isObject(value)) {
      const existingPets = isObject(out.pets)
        ? { ...(out.pets as Record<string, unknown>) }
        : {};
      for (const [petId, petPatch] of Object.entries(value as Record<string, unknown>)) {
        if (petPatch === null) {
          delete existingPets[petId];
        } else if (isObject(petPatch)) {
          existingPets[petId] = mergePetEntry(
            existingPets[petId],
            petPatch as Record<string, unknown>,
          );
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
  return out;
}
