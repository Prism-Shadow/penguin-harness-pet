/**
 * Pure multi-pet normalization and patch helpers shared by `PetStageLayer`, `PetPage`, and
 * `PetEmbedPage`. Keeps backwards compatibility with legacy single-pet `{ pet, mood }` docs
 * while supporting multiple raised companions (`pets: Record<string, PetRecord>`) sharing
 * wallet, pantry, check-in, and default roam/chatter settings (`shared`).
 */
import { describeActiveCharacter, figureNameKey, type PetChatDoc } from "./agent-chat.js";
import type { PanelFigureState, PanelState, PetLanguage, RoamArea, TalkFreq } from "./types.js";
import { localDay } from "./usage.js";

export const STARTER_FOOD = 3;
export const FULLNESS_PER_FEED = 20;

export function detectLanguage(): PetLanguage {
  if (typeof document !== "undefined") {
    const lang = document.documentElement.lang?.toLowerCase() ?? "";
    if (lang.startsWith("en")) return "en";
    if (lang.startsWith("zh")) return "zh";
  }
  if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("en")) {
    return "en";
  }
  return "zh";
}

function streakForDoc(
  checkin: { last?: string; streak?: number } | undefined,
  today: string,
): { checkedInToday: boolean; streak: number } {
  const last = typeof checkin?.last === "string" ? checkin.last : "";
  const rawStreak =
    typeof checkin?.streak === "number" && checkin.streak > 0 ? Math.floor(checkin.streak) : 0;
  if (last === today) {
    return { checkedInToday: true, streak: Math.max(1, rawStreak) };
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (last === localDay(yesterday)) {
    return { checkedInToday: false, streak: rawStreak };
  }
  return { checkedInToday: false, streak: 0 };
}

export function displayNameForPet(pet: PetRecord, language: PetLanguage): string {
  const figName = pet.figureNames?.[figureNameKey(pet.figure)];
  if (typeof figName === "string" && figName.trim() !== "") return figName.trim();
  if (typeof pet.name === "string" && pet.name.trim() !== "") return pet.name.trim();
  if (pet.figure) {
    return describeActiveCharacter(petRecordAsChatDoc(pet), language).displayName;
  }
  return language === "zh" ? "宠物" : "Pet";
}

export function panelStateForPet(
  pet: PetRecord,
  shared: NormalizedShared,
  petCount: number,
  ui: {
    resting: boolean;
    menuAt: { x: number; y: number } | null;
    language: PetLanguage;
  },
): PanelState {
  const today = localDay(new Date());
  const { checkedInToday, streak } = streakForDoc(shared.checkin, today);
  const habits = resolveEffectiveHabits(pet, shared);
  const doing =
    typeof pet.mood?.doing === "string" ? pet.mood.doing : ui.resting ? "sleep" : "idle";
  return {
    petId: pet.id,
    petCount,
    visible: pet.visible !== false,
    name: displayNameForPet(pet, ui.language),
    fullness:
      typeof pet.fullness === "number" ? Math.min(100, Math.max(0, Math.round(pet.fullness))) : 80,
    food: shared.food,
    coins: shared.coins,
    doing,
    resting: ui.resting,
    area: habits.area,
    talk: habits.talk,
    sharedArea: shared.area,
    sharedTalk: shared.talk,
    inheritsArea: habits.inheritsArea,
    inheritsTalk: habits.inheritsTalk,
    language: ui.language,
    ...(typeof pet.projectId === "string" && pet.projectId ? { projectId: pet.projectId } : {}),
    ...(typeof pet.agentId === "string" && pet.agentId ? { agentId: pet.agentId } : {}),
    ...(pet.figure ? { figure: pet.figure } : {}),
    checkedInToday,
    streak,
    menuAt: ui.menuAt,
  };
}

export interface SharedPetDoc {
  food?: number;
  coins?: number;
  mined?: number;
  gift?: boolean;
  checkin?: { last?: string; streak?: number };
  area?: string;
  talk?: string;
}

export interface PetRecord {
  id: string;
  projectId?: string;
  agentId?: string;
  name?: string;
  figureNames?: Record<string, string>;
  fullness?: number;
  /** Optional per-pet override; absent = inherit from `shared.area`. */
  area?: string;
  /** Optional per-pet override; absent = inherit from `shared.talk`. */
  talk?: string;
  /** Whether shown on the desktop stage (default true). */
  visible?: boolean;
  /** Saved horizontal anchor fraction (0.05..0.95). */
  slotX?: number;
  onboarded?: boolean;
  chatSessionId?: string;
  chatFigureKey?: string;
  figure?: PanelFigureState;
  mood?: {
    doing?: string;
    bubble?: string | null;
  };
}

export interface StoredPetDoc extends PetChatDoc {
  shared?: SharedPetDoc;
  pets?: Record<string, Partial<PetRecord>>;
  activePetId?: string;
  pet?: NonNullable<PetChatDoc["pet"]> & {
    coins?: number;
    mined?: number;
    gift?: boolean;
    talk?: string;
    area?: string;
    visible?: boolean;
    slotX?: number;
    onboarded?: boolean;
    checkin?: { last?: string; streak?: number };
  };
  mood?: {
    doing?: string;
    bubble?: string | null;
  };
}

export interface NormalizedShared {
  food: number;
  coins: number;
  mined: number;
  gift: boolean;
  checkin?: { last?: string; streak?: number };
  area: RoamArea;
  talk: TalkFreq;
}

export interface NormalizedPetPool {
  shared: NormalizedShared;
  pets: PetRecord[];
  activePetId: string | null;
}

/** Generates a unique weak-bound pet id so multiple pets may share the same Agent. */
export function createPetId(existingIds: ReadonlySet<string> = new Set()): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const base = `pet_${Date.now().toString(36)}_${rand}`;
  if (!existingIds.has(base)) return base;
  let seq = 2;
  while (existingIds.has(`${base}_${seq}`)) seq++;
  return `${base}_${seq}`;
}

export function petIdOf(projectId?: string | null, agentId?: string | null): string {
  const p = typeof projectId === "string" ? projectId.trim() : "";
  const a = typeof agentId === "string" ? agentId.trim() : "";
  if (p && a) return `${p}/${a}`;
  if (a) return a;
  return "default";
}

export function normalizeArea(raw: unknown): RoamArea {
  if (raw === "page" || raw === "lower" || raw === "dock" || raw === "spot") return raw;
  return "page";
}

export function normalizeTalk(raw: unknown): TalkFreq {
  if (raw === "off" || raw === "rare" || raw === "normal" || raw === "chatty") return raw;
  return "normal";
}

function isValidArea(raw: unknown): raw is RoamArea {
  return raw === "page" || raw === "lower" || raw === "dock" || raw === "spot";
}

function isValidTalk(raw: unknown): raw is TalkFreq {
  return raw === "off" || raw === "rare" || raw === "normal" || raw === "chatty";
}

/**
 * Computes a clean horizontal starting fraction (0..1) so multiple pets don't stack on top
 * of each other on initial mount. Single pet keeps the classic 0.82 right-side anchor.
 */
export function defaultSlotX(index: number, count: number): number {
  if (count <= 1) return 0.82;
  if (count === 2) return index === 0 ? 0.82 : 0.64;
  if (count === 3) return [0.84, 0.66, 0.48][index] ?? 0.5;
  const max = 0.86;
  const min = 0.22;
  const step = (max - min) / Math.max(1, count - 1);
  return Math.max(min, Math.min(max, max - index * step));
}

/**
 * Normalizes a stored document (whether legacy single-pet or multi-pet) into a shared config
 * block and a deterministic list of raised pets.
 */
export function normalizeMultiPet(doc: StoredPetDoc): NormalizedPetPool {
  const legacy = doc.pet ?? {};
  const rawShared = doc.shared ?? {};

  const shared: NormalizedShared = {
    food:
      typeof rawShared.food === "number"
        ? Math.max(0, Math.round(rawShared.food))
        : typeof legacy.food === "number"
          ? Math.max(0, Math.round(legacy.food))
          : STARTER_FOOD,
    coins:
      typeof rawShared.coins === "number"
        ? Math.max(0, Math.round(rawShared.coins * 100) / 100)
        : typeof legacy.coins === "number"
          ? Math.max(0, Math.round(legacy.coins * 100) / 100)
          : 0,
    mined:
      typeof rawShared.mined === "number"
        ? rawShared.mined
        : typeof legacy.mined === "number"
          ? legacy.mined
          : 0,
    gift: rawShared.gift === true || legacy.gift === true,
    ...(rawShared.checkin
      ? { checkin: rawShared.checkin }
      : legacy.checkin
        ? { checkin: legacy.checkin }
        : {}),
    area: normalizeArea(rawShared.area ?? legacy.area),
    talk: normalizeTalk(rawShared.talk ?? legacy.talk),
  };

  const hasPetsMap =
    doc.pets !== undefined &&
    doc.pets !== null &&
    typeof doc.pets === "object" &&
    !Array.isArray(doc.pets);
  const entries = hasPetsMap
    ? Object.entries(doc.pets!).filter(([, v]) => v && typeof v === "object")
    : [];

  let pets: PetRecord[];
  if (hasPetsMap) {
    // Once `doc.pets` exists (even empty `{}` after deleting the last pet), it is authoritative
    // so removing the final entry never resurrects the legacy `doc.pet` mirror.
    pets = entries.map(([key, raw]) => {
      const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : key;
      return {
        ...raw,
        id,
        visible: raw.visible !== false,
      };
    });
  } else {
    const hasLegacyPet =
      legacy.onboarded === true ||
      Boolean(legacy.figure) ||
      (typeof legacy.name === "string" && legacy.name.trim() !== "") ||
      (typeof legacy.agentId === "string" && legacy.agentId.trim() !== "");
    if (hasLegacyPet) {
      const legacyId = petIdOf(legacy.projectId, legacy.agentId);
      pets = [
        {
          id: legacyId,
          ...(legacy.projectId ? { projectId: legacy.projectId } : {}),
          ...(legacy.agentId ? { agentId: legacy.agentId } : {}),
          ...(legacy.name ? { name: legacy.name } : {}),
          ...(legacy.figureNames ? { figureNames: legacy.figureNames } : {}),
          ...(typeof legacy.fullness === "number" ? { fullness: legacy.fullness } : {}),
          ...(legacy.area ? { area: legacy.area } : {}),
          ...(legacy.talk ? { talk: legacy.talk } : {}),
          visible: legacy.visible !== false,
          ...(typeof legacy.slotX === "number" ? { slotX: legacy.slotX } : {}),
          ...(legacy.onboarded === true ? { onboarded: true } : {}),
          ...(legacy.chatSessionId ? { chatSessionId: legacy.chatSessionId } : {}),
          ...(legacy.chatFigureKey ? { chatFigureKey: legacy.chatFigureKey } : {}),
          ...(legacy.figure ? { figure: legacy.figure } : {}),
          ...(doc.mood ? { mood: doc.mood } : {}),
        },
      ];
    } else {
      pets = [];
    }
  }

  const activePetId =
    pets.length === 0
      ? null
      : typeof doc.activePetId === "string" && pets.some((p) => p.id === doc.activePetId)
        ? doc.activePetId
        : pets[0]!.id;

  return { shared, pets, activePetId };
}

export function resolveEffectiveHabits(
  pet: PetRecord,
  shared: NormalizedShared,
): {
  area: RoamArea;
  talk: TalkFreq;
  inheritsArea: boolean;
  inheritsTalk: boolean;
} {
  const area = isValidArea(pet.area) ? pet.area : shared.area;
  const talk = isValidTalk(pet.talk) ? pet.talk : shared.talk;
  return {
    area,
    talk,
    inheritsArea: !isValidArea(pet.area),
    inheritsTalk: !isValidTalk(pet.talk),
  };
}

/** Converts one normalized pet into a legacy-shaped `PetChatDoc` for `agent-chat.ts`. */
export function petRecordAsChatDoc(pet: PetRecord): PetChatDoc {
  return {
    pet: {
      ...(pet.name !== undefined ? { name: pet.name } : {}),
      ...(pet.figureNames !== undefined ? { figureNames: pet.figureNames } : {}),
      ...(typeof pet.fullness === "number" ? { fullness: pet.fullness } : {}),
      ...(pet.projectId !== undefined ? { projectId: pet.projectId } : {}),
      ...(pet.agentId !== undefined ? { agentId: pet.agentId } : {}),
      ...(pet.chatSessionId !== undefined ? { chatSessionId: pet.chatSessionId } : {}),
      ...(pet.chatFigureKey !== undefined ? { chatFigureKey: pet.chatFigureKey } : {}),
      ...(pet.figure !== undefined ? { figure: pet.figure } : {}),
    },
    ...(pet.mood !== undefined ? { mood: pet.mood } : {}),
  };
}

/**
 * Builds an atomic PATCH payload updating a target pet entry and/or shared config while
 * mirroring the primary pet onto legacy `pet` / `mood` facets for CLI compatibility.
 */
export function buildMultiPetPatch(
  doc: StoredPetDoc,
  petId: string,
  changes: {
    pet?: Record<string, unknown>;
    mood?: Record<string, unknown>;
    shared?: Record<string, unknown>;
    makeActive?: boolean;
  },
): Record<string, unknown> {
  const pool = normalizeMultiPet(doc);
  const target = pool.pets.find((p) => p.id === petId);
  const out: Record<string, unknown> = {};

  // When migrating a legacy single-pet document into `{ shared, pets, activePetId }` on the
  // first write, materialize every legacy pet & shared field once and retire `doc.pet` / `doc.mood`
  // so no dual-write mirroring is needed afterwards.
  const migratingFromLegacy = doc.pets === undefined && (pool.pets.length > 0 || doc.pet !== undefined);
  const sharedPatch: Record<string, unknown> = {};
  if (migratingFromLegacy && doc.pet) {
    const legacy = doc.pet;
    const rawShared = doc.shared ?? {};
    for (const key of ["food", "coins", "mined", "gift", "checkin", "area", "talk"] as const) {
      if (legacy[key] !== undefined && rawShared[key] === undefined) {
        sharedPatch[key] = legacy[key];
      }
    }
  }
  if (changes.shared) {
    Object.assign(sharedPatch, changes.shared);
  }
  if (Object.keys(sharedPatch).length > 0) {
    out.shared = sharedPatch;
  }

  if (changes.pet || changes.mood) {
    const petsPatch: Record<string, unknown> = {};
    if (migratingFromLegacy) {
      for (const existing of pool.pets) {
        petsPatch[existing.id] = { ...existing };
      }
    }
    const baseEntry: Record<string, unknown> =
      migratingFromLegacy && target !== undefined
        ? { ...target }
        : {
            ...(target?.projectId ? { projectId: target.projectId } : {}),
            ...(target?.agentId ? { agentId: target.agentId } : {}),
          };
    const entryPatch: Record<string, unknown> = {
      ...baseEntry,
      id: petId,
      ...(changes.pet ?? {}),
      ...(changes.mood
        ? {
            mood: {
              ...(migratingFromLegacy && target !== undefined ? target.mood : undefined),
              ...changes.mood,
            },
          }
        : {}),
    };
    petsPatch[petId] = entryPatch;
    out.pets = petsPatch;
  }

  if (changes.makeActive) {
    out.activePetId = petId;
  }
  if (migratingFromLegacy) {
    out.pet = null;
    out.mood = null;
  }

  return out;
}
