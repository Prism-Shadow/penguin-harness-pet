import type { PetStage, PetFigureInstance } from "./contract.js";

export function penguinFigure(stage: PetStage, body: HTMLElement): PetFigureInstance {
  const eyes = body.querySelector<SVGGElement>("[data-penguin-eyes]")!;
  const wing = body.querySelector<SVGGElement>("[data-penguin-wing]")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let x = stage.start?.x ?? stage.bounds().W / 2;
  let pressed = false;
  let target: number | null = null;
  let asleep = false;
  let paused = false;
  let elapsed = 0;
  let wave = 0;
  let lift = 0;
  const greet = () => {
    wave = 0.7;
  };
  return {
    step(dt) {
      elapsed += dt;
      wave = Math.max(0, wave - dt);
      if (target !== null && !paused && !asleep) {
        const distance = target - x;
        if (Math.abs(distance) <= 65 * dt || motion.matches) {
          x = target;
          target = null;
        } else {
          x += Math.sign(distance) * 65 * dt;
        }
      }
      const swing = motion.matches || asleep ? 0 : Math.sin((wave * Math.PI) / 0.7);
      lift =
        swing * 9 + (target !== null && !motion.matches ? 4 * Math.abs(Math.sin(elapsed * 9)) : 0);
      const bottom = stage.bounds().floorY;
      body.style.transform = `translate3d(${x - 64}px,${bottom - 118 - lift}px,0)`;
      const blink = !motion.matches && elapsed % 4 > 3.86;
      eyes.style.transform = asleep || blink ? "scaleY(0.14)" : "";
      wing.style.transform = swing ? `rotate(${-112 * swing}deg)` : "";
    },
    layout() {
      const y = stage.bounds().floorY - lift;
      return { hit: [{ x, y: y - 55, r: 54 }], bubble: { x, y: y - 114 } };
    },
    walk(to) {
      if (asleep || paused) return false;
      target = to;
      return true;
    },
    stopWalk() {
      target = null;
    },
    place(to) {
      x = to;
      target = null;
    },
    set(s) {
      asleep = s.state === "sleep";
      paused = s.dialogOpen === true || s.roam === "off";
      if (paused || asleep) target = null;
    },
    cue: greet,
    pointer(type, at) {
      if (type === "down") {
        pressed = true;
        stage.emit("touch", { kind: "poke" });
      } else if (type === "move" && pressed && at) {
        x = at.x;
      } else if (type !== "move") {
        pressed = false;
      }
    },
    talk() {
      if (!wave) greet();
    },
  };
}
