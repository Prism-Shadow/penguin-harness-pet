/**
 * The pet figure contract: what a figure driver module (`@penguinharness/pet-live2d-cubism`,
 * `@penguinharness/pet-live2d-coopanion`, or another driver registered on `PetWebModule.drivers`)
 * implements, and what `PetWebModule` calls.
 */
import { Interface, type Slot } from "@prismshadow/penguin-core/kernel";

/** The stage `PetWebModule` hands `createFigure`: the DOM root, bounds, and callbacks. */
export interface PetStage {
  /** The stage element; the driver appends its canvas or element tree inside it. */
  root: HTMLElement;
  /** The stage's dimensions right now, in CSS pixels. */
  bounds(): {
    W: number;
    H: number;
    /** The ground line's y, in stage pixels. */
    floorY: number;
    /** The figure's unit scale in CSS pixels (~48 at a typical window size). */
    S: number;
  };
  /** Scale of local artwork relative to the stage, used to plant feet in stage coordinates. */
  displayScale?(): number;
  /** Reports an event from the figure (`"touch"` when a pointer-down hits her). */
  emit(kind: string, detail?: unknown): void;
  /** Shows a speech bubble above her head. */
  talk(text: string): void;
  /** Where to drop her on the first frame, in stage pixels. */
  start?: { x: number; y: number };
}

/** The configuration `PetWebModule` hands `createFigure`. */
export interface PetFigureConfig {
  /** Optional base URL for the driver's assets. */
  url?: string;
  /** The stored `pet.figure` object verbatim. */
  figure?: unknown;
  /** Reads the app's current dark-mode state. */
  dark?: () => boolean;
}

/** Where the pet is on the stage right now, in stage pixels. */
export interface PetFigureLayout {
  /** Circles that count as touching the pet. */
  hit: ReadonlyArray<{ x: number; y: number; r: number }>;
  /** Where the speech bubble's tail points (above her head). */
  bubble: { x: number; y: number };
}

/** A live figure on the stage: what `createFigure(stage, config)` resolves to. */
export interface PetFigureInstance {
  /** Advances the figure by `dt` seconds and draws one frame. */
  step(dt: number): void;
  /** Optional minimum delay until the next step. Infinity sleeps until interaction or resize. */
  nextFrameMs?(): number;
  /** Where the figure's hit circles and speech-bubble anchor sit right now. */
  layout(): PetFigureLayout;
  /** Plays a named motion or expression (`"excited"`, `"sad"`, `"sit"`, `"sleep"`, `"stand"`). */
  do?(word: string): void;
  /** A small moment on top of the current state (`"bounce"`, `"nod"`, `"cheer"`, `"wave"`, `"eat"`). */
  cue?(kind: string): void;
  /** Walks to `x` (stage pixels); answers false when the figure cannot walk right now. */
  walk?(x: number, run?: boolean): boolean;
  /** Stops a walk in progress. */
  stopWalk?(): void;
  /** Forwards a pointer event in stage coordinates (`at` is null on `"cancel"` / `"leave"`). */
  pointer?(
    type: "down" | "move" | "up" | "cancel" | "leave",
    at: { x: number; y: number } | null,
  ): void;
  /** Places the figure at `x` (and optional `y`) facing `facing`, when not walking. */
  place?(x: number, facing: 1 | -1, y?: number): void;
  /** Tells the figure about stage conditions. */
  set?(s: { roam?: "free" | "off"; dialogOpen?: boolean; state?: string; dark?: boolean }): void;
  /** Legacy speech pulse: nudges the mouth open. */
  talk?(): void;
  /** Re-measures the stage after a window resize. */
  resize?(): void;
  /** Tears down the figure and removes what it appended to `stage.root`. */
  dispose?(): void;
  /** Words `do(word)` understands on this figure. */
  readonly words?: readonly string[];
}

export type CreatePetFigure = (
  stage: PetStage,
  config: PetFigureConfig,
) => Promise<PetFigureInstance>;

/** What a figure driver module exports. */
export interface FigureDriverModule {
  createFigure: CreatePetFigure;
}

/** Data half of a `PetWebModule.drivers` slot contribution. */
export interface PetFigureDriverContribution {
  /** Driver package identifier, e.g. `"@penguinharness/pet-live2d-cubism"`. */
  driver: string;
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
