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

/** The settings store keys owned by the pet's companion Live2D drivers. */
export const PET_DRIVER_CONFIG_KEYS = [
  "plugin-config:pet-live2d-coopanion",
  "plugin-config:pet-live2d-cubism",
] as const;

/** Clears any saved Live2D driver folder configuration in the settings store. */
export function clearPetDriverConfigs(settings: SettingsStore): string[] {
  const changes = new Map<string, string>();
  for (const key of PET_DRIVER_CONFIG_KEYS) {
    const raw = settings.get(key);
    if (raw === null) continue;
    const config: unknown = JSON.parse(raw);
    if (typeof config !== "object" || config === null || Array.isArray(config)) {
      throw new Error(`Invalid driver configuration for ${key}.`);
    }
    const field = key === PET_DRIVER_CONFIG_KEYS[0] ? "packDir" : "modelDir";
    // Drivers accept flat values and values nested under their group id.
    const values = config as Record<string, unknown>;
    const nested = values[key.slice("plugin-config:".length)];
    for (const source of [values, nested]) {
      if (typeof source !== "object" || source === null || Array.isArray(source)) continue;
      if (!Object.hasOwn(source, field)) continue;
      delete (source as Record<string, unknown>)[field];
      changes.set(key, JSON.stringify(values));
    }
  }
  // Validate both documents before touching either one.
  for (const [key, value] of changes) settings.set(key, value);
  return [...changes.keys()];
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
