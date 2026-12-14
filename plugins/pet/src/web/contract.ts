/** Compatibility surface for Pet extensions. Live2D owns the figure contract. */
import { Interface, type Slot } from "@prismshadow/penguin-core/kernel";
import type {
  CreateFigure as CreatePetFigure,
  FigureDriverContribution as PetFigureDriverContribution,
} from "@penguinharness/live2d/sdk";
export type { CreatePetFigure, PetFigureDriverContribution };
export type {
  FigureStage as PetStage,
  FigureConfig as PetFigureConfig,
  FigureLayout as PetFigureLayout,
  FigureInstance as PetFigureInstance,
  FigureDriverModule,
} from "@penguinharness/live2d/sdk";

/** The host reads the shared registry but cannot change another host's drivers. */
@Interface()
export abstract class Live2DSource {
  abstract listLive2D(): readonly string[];
  abstract resolveLive2D(id: string): CreatePetFigure | undefined;
}

export interface PetFigureDriversSlots {
  /** Figure drivers contributed by companion web modules. */
  drivers: Slot<PetFigureDriverContribution, CreatePetFigure>;
}

@Interface()
export abstract class PetFigureDrivers {
  abstract resolve(driver: string): CreatePetFigure | undefined;
  abstract list(): readonly string[];
}

const driverRegistry = new Map<string, CreatePetFigure>();

/** Registers a figure driver factory by package id. */
export function registerPetFigureDriver(driver: string, factory: CreatePetFigure): void {
  driverRegistry.set(driver, factory);
}

/** Resolves a registered figure driver factory by package id. */
export function resolvePetFigureDriver(driver: string): CreatePetFigure | undefined {
  return driverRegistry.get(driver);
}

/** Lists all registered figure driver package ids. */
export function listPetFigureDrivers(): readonly string[] {
  return [...driverRegistry.keys()];
}

/** Clears the fallback module-level driver registry when a fresh Web App container setups. */
export function clearPetFigureDrivers(): void {
  driverRegistry.clear();
}

/** Resolve old saved preferences without changing unknown extension ids or "none". */
export function live2DId(id: string): string {
  switch (id) {
    case "@penguinharness/pet-live2d-coopanion":
      return "@penguinharness/live2d-coopanion";
    case "@penguinharness/pet-live2d-cubism":
      return "@penguinharness/live2d-cubism";
    default:
      return id;
  }
}
