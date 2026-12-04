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
export interface PetState {
  /** The persistent facet. */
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

function amountOf(value: unknown, whole: boolean): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const n = whole ? Math.round(value) : Math.round(value * 100) / 100;
  return Math.min(AMOUNT_CAP, Math.max(0, n));
}

function isObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  for (const [facet, value] of Object.entries(update)) {
    if (value === null) {
      delete out[facet];
      continue;
    }
    if (facet === "pet" && isObject(value)) {
      const pet = { ...(isObject(out[facet]) ? (out[facet] as Record<string, unknown>) : {}) };
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (k === "fullness") {
          const fullness = fullnessOf(v);
          if (fullness === undefined) delete pet.fullness;
          else pet.fullness = fullness;
        } else if (k === "food" || k === "coins") {
          const amount = amountOf(v, k === "food");
          if (amount === undefined) delete pet[k];
          else pet[k] = amount;
        } else if (v === null) delete pet[k];
        else pet[k] = v;
      }
      out[facet] = pet;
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
