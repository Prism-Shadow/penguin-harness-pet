import type { PetFigureLayout } from "./contract.js";
import { placeSurfaces } from "./stage-geometry.js";

const px = (n: number) => Math.round(n) + "px";
function place(el: HTMLElement, x: number, y: number) {
  // The host's pop-in animation owns transform, including its filled final frame.
  const translate = `${px(x)} ${px(y)}`;
  if (el.style.translate !== translate) el.style.translate = translate;
  if (el.style.opacity === "0") el.style.opacity = "1";
}

// Measurement can force synchronous layout after a driver writes to its canvas or SVG.
// Only read on first paint and when the overlay or viewport actually changes size.
export function createSurfacePainter() {
  const sizes = new Map<HTMLElement, { width: number; height: number }>();
  function size(el: HTMLElement | null, maxWidth: string, heightLimit: number) {
    if (!el) return null;
    const maxHeight = px(Math.max(1, Math.floor(heightLimit)));
    if (el.style.maxWidth !== maxWidth || el.style.maxHeight !== maxHeight) {
      el.style.maxWidth = maxWidth;
      el.style.maxHeight = maxHeight;
      sizes.delete(el);
    }
    let value = sizes.get(el);
    if (!value) {
      value = { width: el.offsetWidth, height: el.offsetHeight };
      sizes.set(el, value);
    }
    return value;
  }
  function paint(
    layout: PetFigureLayout,
    hitBox: HTMLElement | null,
    chat: HTMLElement | null,
    reply: HTMLElement | null,
  ) {
    const hit = layout.hit[0];
    if (chat || reply) {
      const vv = window.visualViewport;
      const view = {
        left: vv?.offsetLeft ?? 0,
        top: vv?.offsetTop ?? 0,
        width: vv?.width ?? window.innerWidth,
        height: vv?.height ?? window.innerHeight,
      };
      const maxWidth = px(Math.max(1, view.width - 20));
      // Reserve both viewport margins and a gap on each side of the composer.
      // Its height is independent of the reply, even as the keyboard or stream changes.
      const room = view.height - 40;
      const chatSize = size(chat, maxWidth, Math.min(240, Math.max(56, room * 0.65)));
      // At least half the remaining space is available on one side of the composer.
      const replyLimit = chatSize ? (room - chatSize.height) / 2 : view.height * 0.32;
      const replySize = size(reply, maxWidth, Math.min(240, replyLimit));
      const { input, bubble } = placeSurfaces(layout, view, chatSize, replySize);
      if (input && chat) place(chat, input.x, input.y);
      if (bubble && reply) place(reply, bubble.x, bubble.y);
    }
    if (hitBox) {
      if (!hit || hit.r <= 0) {
        hitBox.style.visibility = "hidden";
        return;
      }
      const d = Math.max(44, Math.round(hit.r * 2));
      if (hitBox.style.width !== px(d)) hitBox.style.width = hitBox.style.height = px(d);
      hitBox.style.visibility = "visible";
      place(hitBox, hit.x - d / 2, hit.y - d / 2);
    }
  }
  return { paint, invalidate: () => sizes.clear() };
}
