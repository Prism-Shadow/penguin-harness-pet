import type { PetFigureInstance, PetStage } from "./contract.js";

interface Walk {
  from: number;
  to: number;
  stride: number;
  steps: number;
  phase: number;
  cadence: number;
}

const translate = (x: number, y: number) => `translate(${x}px, ${y}px)`;
const rotate = (degrees: number) => `rotate(${degrees}deg)`;

/** Each step has a fixed contact point in stage space. The first and last
 * steps cover half the usual distance so both feet start and finish together. */
function gait({ from, stride, steps, phase }: Walk, scale: number) {
  const step = Math.floor(phase);
  const t = phase - step;
  const first = step === 0;
  const last = step === steps - 1;
  const contact = from + step * stride;
  const travel = first ? (t * t) / 2 : last ? -((1 - t) ** 2) / 2 : t - 0.5;
  const x = contact + travel * stride;
  // The host scales artwork about the moving body, but stage positions are in CSS pixels.
  const planted = (contact - x) / scale;
  const ease = t * t * (3 - 2 * t);
  const reach = first ? ease : last ? ease - 1 : 2 * ease - 1;
  const arc = Math.sin(t * Math.PI);
  const strength = Math.min(1, Math.abs(stride) / (12 * scale));
  const direction = Math.sign(stride);
  const leftPlanted = (step % 2 === 0) === direction > 0;
  const sway = (leftPlanted ? -1 : 1) * arc * strength;
  const lift = arc * arc * strength;
  const support = translate(planted, 0);
  const swing = `${translate(planted + (reach * stride) / scale, -9 * lift)} ${rotate(-direction * 18 * lift)}`;
  return {
    x,
    left: leftPlanted ? support : swing,
    right: leftPlanted ? swing : support,
    sway,
    rise: 2.5 * lift,
    flutter: direction * (22 * arc + 10 * Math.sin(2 * Math.PI * t)) * strength,
  };
}

export function penguinFigure(
  stage: PetStage,
  body: HTMLElement,
): PetFigureInstance & { nextFrameMs(): number } {
  const part = (name: string) => body.querySelector<SVGElement>(`[data-penguin-${name}]`)!;
  const layer = (name: string) => part(name).style;
  const leftFoot = layer('foot="left"');
  const rightFoot = layer('foot="right"');
  const leftWing = layer('wing="left"');
  const rightWing = layer('wing="right"');
  const torso = layer("torso");
  const face = layer("face");
  const eyes = part("eyes");
  const beak = layer("beak");
  const scarf = layer("scarf");
  const lift = layer("lift");
  const shadow = layer("shadow");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let x = stage.start?.x ?? stage.bounds().W / 2;
  let facing = 0;
  let pressed = false;
  let walk: Walk | null = null;
  let asleep = false;
  let paused = false;
  let gesture = "";
  let pulse = 0;
  let speech = 0;
  let hop = 0;
  let sway = 0;
  let rise = 0;

  // Only the brief eyelid motion needs animation. Each penguin waits independently
  // between blinks without waking the stage or keeping a running animation.
  let blinkTimer: ReturnType<typeof setTimeout> | undefined;
  let blink: Animation | undefined;
  function scheduleBlink() {
    if (asleep || motion.matches || !eyes.animate || body.ownerDocument?.hidden) return;
    blinkTimer = setTimeout(
      () => {
        blink = eyes.animate(
          { transform: ["scaleY(1)", "scaleY(0.1)", "scaleY(1)"] },
          { duration: 170, easing: "ease-in-out" },
        );
        scheduleBlink();
      },
      2400 + Math.random() * 3800,
    );
  }
  function cancelBlink() {
    clearTimeout(blinkTimer);
    blink?.cancel();
    blink = undefined;
  }
  function resetBlink() {
    cancelBlink();
    scheduleBlink();
  }
  motion.addEventListener?.("change", resetBlink);
  body.ownerDocument?.addEventListener("visibilitychange", resetBlink);
  scheduleBlink();

  function cue(kind: string) {
    if (asleep || motion.matches) return;
    gesture = kind;
    pulse = 1;
  }

  return {
    nextFrameMs() {
      return walk || pulse || speech ? 0 : Infinity;
    },
    step(dt) {
      if (walk) {
        walk.phase += dt * walk.cadence;
        if (motion.matches || walk.phase >= walk.steps) {
          x = walk.to;
          walk = null;
        }
      }
      const pose = walk && gait(walk, stage.displayScale?.() ?? 1);
      x = pose?.x ?? x;
      sway = pose?.sway ?? 0;
      rise = pose?.rise ?? 0;
      leftFoot.transform = pose?.left ?? "";
      rightFoot.transform = pose?.right ?? "";

      pulse = motion.matches ? 0 : Math.max(0, pulse - dt / 0.7);
      speech = motion.matches ? 0 : Math.max(0, speech - dt / 0.48);
      const beat = Math.sin(pulse * Math.PI);
      const nod = gesture === "nod" || gesture === "eat" ? beat : 0;
      const cheer = gesture === "cheer" ? beat : 0;
      const wave = gesture === "wave" ? beat * (90 + 16 * Math.sin(5 * Math.PI * pulse)) : 0;
      const flap = 12 * Math.abs(sway) + 24 * beat + 48 * cheer;
      hop = (gesture === "bounce" || gesture === "cheer") && !walk ? 10 * beat : 0;

      // Keep the shadow on the floor and the feet outside the torso's roll.
      body.style.transform = `translate3d(${x - 64}px,${stage.bounds().floorY - 118}px,0)`;
      shadow.transform = `scaleX(${1 - hop * 0.018 - rise * 0.02})`;
      lift.transform = translate(0, -hop);
      torso.transform = `${translate(3.5 * sway, -rise + 2 * nod)} ${rotate(4.5 * sway - 4 * nod)} scaleY(${asleep ? 0.91 : 1})`;
      face.transform = `${translate(4 * facing, asleep ? 4 : 3 * nod)} ${rotate(-2 * sway + 6 * nod)}`;
      eyes.style.transform = asleep ? "scaleY(0.12)" : "";
      beak.transform = `translateX(${2 * facing}px) scaleY(${1 + 0.6 * Math.abs(Math.sin(speech * Math.PI * 3))})`;
      leftWing.transform = rotate(flap + 14 * sway + (facing < 0 ? wave : 0));
      rightWing.transform = rotate(-flap + 14 * sway - (facing >= 0 ? wave : 0));
      scarf.transform = rotate(
        (pose?.flutter ?? 0) + 10 * sway + 23 * beat * Math.sin(3 * Math.PI * pulse),
      );
    },
    layout() {
      const y = stage.bounds().floorY - hop - rise;
      return { hit: [{ x, y: y - 55, r: 54 }], bubble: { x: x + 9 * sway, y: y - 114 } };
    },
    walk(to, run) {
      if (asleep || paused || pressed) return false;
      const distance = to - x;
      if (!distance) {
        walk = null;
        return true;
      }
      facing = Math.sign(distance);
      const scale = stage.displayScale?.() ?? 1;
      const intervals = Math.max(1, Math.round(Math.abs(distance) / (18 * scale)));
      const stride = distance / intervals;
      walk = {
        from: x,
        to,
        stride,
        steps: intervals + 1,
        phase: 0,
        cadence: (run ? 105 : 65) / Math.max(8, Math.abs(stride) / scale),
      };
      return true;
    },
    stopWalk() {
      walk = null;
    },
    place(to, direction) {
      x = to;
      facing = direction;
      walk = null;
    },
    set(s) {
      const wasAsleep = asleep;
      asleep = s.state === "sleep";
      if (wasAsleep !== asleep) resetBlink();
      paused = s.dialogOpen === true || s.roam === "off";
      if (paused || asleep) walk = null;
      if (asleep) pulse = speech = 0;
    },
    dispose() {
      motion.removeEventListener?.("change", resetBlink);
      body.ownerDocument?.removeEventListener("visibilitychange", resetBlink);
      cancelBlink();
    },
    cue,
    pointer(type, at) {
      if (type === "down") {
        pressed = true;
        walk = null;
        cue("nod");
        stage.emit("touch", { kind: "poke" });
      } else if (type === "move" && pressed && at) {
        if (at.x !== x) facing = Math.sign(at.x - x);
        x = at.x;
      } else if (type !== "move") {
        pressed = false;
      }
    },
    talk() {
      if (asleep || motion.matches) return;
      speech = 1;
      if (!pulse) cue("wave");
    },
  };
}
