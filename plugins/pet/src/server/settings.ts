/**
 * The settings store, as the pet sees it: the server's settings mechanism, declared here as
 * the consumer's own interface so the package depends on no harness type.
 */
import { Interface } from "@prismshadow/penguin-core/plugin";
import { mergePetState } from "./pet-state.js";

@Interface()
export abstract class SettingsStore {
  abstract get(key: string): string | null;
  abstract set(key: string, value: string): void;
  /** Hears every write, by key. Returns the unsubscribe. */
  abstract watch(listener: (key: string) => void): () => void;
}

/** How the pet's faces reach one document: read it, merge an update over it, or reset it. */
export interface PetStateChannel {
  /** The stored document, as data (an object; an unparsable stored document reads as empty). */
  read(): unknown;
  /** Merges the update over the stored document, keeps it, and answers the merged document. */
  merge(update: Record<string, unknown>): Record<string, unknown>;
  /** Clears the stored document back to an empty object. */
  reset(): Record<string, unknown>;
}

/** The key one plugin package's state lives under in the settings store. */
export const petStateKey = (pkg: string): string => `plugin-state:${pkg}`;

/** Only reset legacy Pet-owned groups, never shared live2d-* driver settings. */
export const PET_DRIVER_CONFIG_KEYS = [
  "plugin-config:pet-live2d-coopanion",
  "plugin-config:pet-live2d-cubism",
] as const;

/** Clears any saved Live2D driver folder configuration in the settings store. */
export function clearPetDriverConfigs(settings: SettingsStore): string[] {
  const cleared: string[] = [];
  for (const key of PET_DRIVER_CONFIG_KEYS) {
    if (settings.get(key) !== null) {
      settings.set(key, "{}");
      cleared.push(key);
    }
  }
  return cleared;
}

/**
 * The pet's state channel over the settings store: one JSON document per package, merged
 * shallowly (pet-state.ts owns the pet's facet rules).
 */
export function petStateChannel(settings: SettingsStore, pkg: string): PetStateChannel {
  const key = petStateKey(pkg);
  const read = (): unknown => {
    const raw = settings.get(key);
    if (raw === null) return {};
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return {};
    }
  };
  return {
    read,
    merge(update) {
      const next = mergePetState(read(), update);
      settings.set(key, JSON.stringify(next));
      return next;
    },
    reset() {
      settings.set(key, "{}");
      return {};
    },
  };
}
