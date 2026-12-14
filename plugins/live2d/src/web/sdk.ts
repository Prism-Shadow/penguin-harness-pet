/** A caller-owned model. Implement read as an allowlist over the chosen files. */
export interface ModelSource {
  settings: Record<string, unknown>;
  read(path: string): Promise<ArrayBuffer>;
}

/** The stage the host hands `createFigure`: the DOM root, bounds, and callbacks. */
export interface FigureStage {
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
  /** Reports an event from the figure (`"touch"` when a pointer-down hits her). */
  emit(kind: string, detail?: unknown): void;
  /** Shows a speech bubble above her head. */
  talk(text: string): void;
  /** Where to drop her on the first frame, in stage pixels. */
  start?: { x: number; y: number };
}

/** The configuration the host hands `createFigure`. */
export interface FigureConfig {
  /** Optional in-memory Cubism source. Never supplied through the persisted figure block. */
  model?: ModelSource;
  /** Optional base URL for the driver's assets. */
  url?: string;
  /** The stored `figure` object verbatim. */
  figure?: unknown;
  /** Reads the app's current dark-mode state. */
  dark?: () => boolean;
}

/** Where the figure is on the stage right now, in stage pixels. */
export interface FigureLayout {
  /** Circles that count as touching the figure. */
  hit: ReadonlyArray<{ x: number; y: number; r: number }>;
  /** Where the speech bubble's tail points (above her head). */
  bubble: { x: number; y: number };
}

/** A live figure on the stage: what `createFigure(stage, config)` resolves to. */
export interface FigureInstance {
  /** Advances the figure by `dt` seconds and draws one frame. */
  step(dt: number): void;
  /** Where the figure's hit circles and speech-bubble anchor sit right now. */
  layout(): FigureLayout;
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
  /** Set a normalized voice level (0..1), or null to release manual lip sync. */
  setMouth?(level: number | null): void;
  /** Legacy speech pulse: nudges the mouth open. */
  talk?(): void;
  /** Re-measures the stage after a window resize. */
  resize?(): void;
  /** Tears down the figure and removes what it appended to `stage.root`. */
  dispose?(): void;
  /** Words `do(word)` understands on this figure. */
  readonly words?: readonly string[];
}

export type CreateFigure = (stage: FigureStage, config: FigureConfig) => Promise<FigureInstance>;

/** What a figure driver module exports. */
export interface FigureDriverModule {
  createFigure: CreateFigure;
}

/** Data half of a `Live2DWebModule.drivers` slot contribution. */
export interface FigureDriverContribution {
  /** Driver package identifier, e.g. `"@penguinharness/live2d-cubism"`. */
  driver: string;
}

/** One registry per host. No window singleton, renderer imports, device access or UI. */
export function createRegistry() {
  const factories = new Map<string, CreateFigure>();
  const resolve = (id: string) => factories.get(id);
  const list = (): readonly string[] => [...factories.keys()];
  return {
    register(id: string, create: CreateFigure) {
      if (!id.trim() || typeof create !== "function")
        throw new TypeError("Expected a driver id and factory");
      if (factories.has(id)) throw new Error("Duplicate Live2D driver: " + id);
      factories.set(id, create);
      let active = true;
      return () => {
        if (active) factories.delete(id);
        active = false;
      };
    },
    list,
    resolve,
    async create(id: string, stage: FigureStage, config: FigureConfig = {}) {
      const factory = resolve(id);
      if (!factory) throw new Error("No Live2D driver: " + id);
      return factory(stage, config);
    },
  };
}
