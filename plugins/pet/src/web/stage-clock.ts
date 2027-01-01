import type { PetFigureInstance } from "./contract.js";

type Track = { last: number; due: number; paint(): void };

/** One animation frame for the stage, and at most one alarm when everyone is resting. */
export class StageClock {
  private tracks = new Map<PetFigureInstance, Track>();
  private frame: number | null = null;
  private alarm: number | null = null;

  add(figure: PetFigureInstance, paint: () => void) {
    if (!this.tracks.size) {
      document.addEventListener("visibilitychange", this.visibility);
      window.addEventListener("resize", this.resize);
    }
    this.tracks.set(figure, { last: performance.now(), due: 0, paint });
    this.request();
    return () => {
      this.tracks.delete(figure);
      if (!this.tracks.size) {
        document.removeEventListener("visibilitychange", this.visibility);
        window.removeEventListener("resize", this.resize);
        this.cancel();
      }
    };
  }

  wake(figure: PetFigureInstance) {
    const track = this.tracks.get(figure);
    if (!track) return;
    if (track.due === Infinity) track.last = performance.now();
    track.due = 0;
    this.request();
  }

  private resize = () => {
    for (const figure of this.tracks.keys()) figure.resize?.();
    this.visibility();
  };

  private visibility = () => {
    this.cancel();
    if (document.hidden) return;
    const now = performance.now();
    for (const track of this.tracks.values()) {
      track.last = now;
      track.due = 0;
    }
    this.request();
  };

  private cancel() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    if (this.alarm !== null) window.clearTimeout(this.alarm);
    this.frame = this.alarm = null;
  }

  private request = () => {
    if (this.frame !== null || document.hidden || !this.tracks.size) return;
    if (this.alarm !== null) window.clearTimeout(this.alarm);
    this.alarm = null;
    this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.frame = null;
    if (document.hidden) return;
    let earliest = Infinity;
    for (const [figure, track] of this.tracks) {
      if (now + 0.5 >= track.due) {
        const dt = Math.min(0.1, Math.max(0, (now - track.last) / 1000));
        track.last = now;
        try {
          figure.step(dt);
          track.paint();
          const delay = figure.nextFrameMs?.() ?? 0;
          track.due = delay > 0 ? now + delay : 0;
        } catch (error) {
          // A broken third-party driver must not stop the other pets or flood the console.
          track.due = Infinity;
          console.error("[pet] Failed to render figure", error);
        }
      }
      earliest = Math.min(earliest, track.due);
    }
    if (earliest === Infinity || this.frame !== null) return;
    const wait = earliest - performance.now();
    if (wait > 40) this.alarm = window.setTimeout(this.request, wait - 12);
    else this.request();
  };
}
