import { useEffect, useMemo, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { PetFigureInstance } from "./contract.js";

const DRAG_THRESHOLD = 6;

type FigureRef = RefObject<PetFigureInstance | null>;
type Drop = (slotX: number) => void;
type EndReason = "up" | "released" | "cancel" | "dispose";

/** One owner per hit box. The window listeners live only as long as that pointer does. */
export function createPetDrag(figureRef: FigureRef) {
  let active: { pointerId: number; finish(reason: EndReason): void } | null = null;
  let taps = 0;

  function begin(target: HTMLElement, down: PointerEvent, onDrop: Drop) {
    if (!down.isPrimary || down.button !== 0) return;
    if (active) {
      if (active.pointerId !== down.pointerId) return;
      // A fresh press with the same ID proves the previous release was missed.
      active.finish("cancel");
    }
    const view = target.ownerDocument.defaultView;
    const figure = figureRef.current;
    const hit = figure?.layout().hit[0];
    if (!view || !figure || !hit) return;

    const { pointerId, clientX, clientY } = down;
    const radius = hit.r;
    const origin = { x: hit.x, y: hit.y };
    let last = origin;
    let dragging = false;
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };

    const move = (event: MouseEvent) => {
      const dx = event.clientX - clientX;
      const dy = event.clientY - clientY;
      if (!dragging) {
        if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
        dragging = true;
        taps = 0;
        // Cubism sets its center to the pointer. Starting at the hit center also
        // preserves the grab offset for drivers that track relative movement.
        figure.pointer?.("down", origin);
      }

      const width = Math.max(1, view.innerWidth);
      const margin = Math.min(width / 2, Math.max(width * 0.08, radius));
      // A scaled pet can already overlap the margin. A vertical pull alone
      // should never snap it sideways or change its saved slot.
      const x =
        last.x === origin.x && Math.abs(dx) <= DRAG_THRESHOLD
          ? origin.x
          : Math.max(margin, Math.min(width - margin, origin.x + dx));
      const y = origin.y + dy;
      if (x === last.x && y === last.y) return;
      if (figure.pointer) {
        figure.pointer("move", { x, y });
      } else if (x !== last.x) {
        figure.place?.(x, x < last.x ? -1 : 1);
      }
      last = { x, y };
    };

    const finish = (reason: EndReason, event?: MouseEvent) => {
      listeners.abort();
      if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId);
      try {
        if (figureRef.current !== figure) {
          taps = 0;
          return;
        }
        // A quick flick may deliver only down and up. Buttonless re-entry has no
        // reliable release coordinates, so use the last held position instead.
        if (event) move(event);
        if (!dragging) {
          if (reason !== "up" || !event) {
            taps = 0;
            return;
          }
          // Cubism emits a poke on down. Only a confirmed tap can initiate chat.
          active = null;
          taps++;
          figure.pointer?.("down", { x: clientX, y: clientY });
          figure.pointer?.("up", { x: event.clientX, y: event.clientY });
          return;
        }

        if (reason === "cancel" || reason === "dispose") figure.pointer?.("cancel", null);
        else figure.pointer?.("up", last);
        if (reason === "dispose") return;

        const x = figure.layout().hit[0]?.x;
        if (x !== undefined && Math.abs(x - origin.x) > DRAG_THRESHOLD) {
          const fraction = Math.max(0.08, Math.min(0.92, x / Math.max(1, view.innerWidth)));
          onDrop(Math.round(fraction * 1000) / 1000);
        }
      } finally {
        active = null;
      }
    };

    active = { pointerId, finish };
    figure.stopWalk?.();
    view.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== pointerId) return;
        if (figureRef.current !== figure) finish("cancel");
        else if (!(event.buttons & 1)) finish("released");
        else move(event);
      },
      options,
    );
    view.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerId === pointerId) finish("up", event);
      },
      options,
    );
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === pointerId) finish("cancel");
    };
    view.addEventListener("pointercancel", onCancel, options);
    target.addEventListener("lostpointercapture", onCancel, options);
    view.addEventListener("blur", () => finish("cancel"), { signal: listeners.signal });
    if (down.pointerType === "mouse") {
      view.addEventListener(
        "mouseup",
        (event) => {
          if (event.button === 0) finish("up", event);
        },
        options,
      );
      view.addEventListener(
        "mousemove",
        (event) => {
          if (!(event.buttons & 1)) finish("released");
        },
        options,
      );
    }
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Window capture still covers releases outside the hit box.
    }
  }

  return {
    begin,
    isActive: () => active !== null,
    canDoubleClick: () => !active && taps >= 2,
    dispose: () => active?.finish("dispose"),
  };
}

export function usePetDrag({
  figureRef,
  onDrop,
  onDoubleClick,
}: {
  figureRef: FigureRef;
  onDrop: Drop;
  onDoubleClick: () => void;
}) {
  const drag = useMemo(() => createPetDrag(figureRef), [figureRef]);
  useEffect(() => drag.dispose, [drag]);

  return {
    isActive: drag.isActive,
    handlers: {
      onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
        drag.begin(event.currentTarget, event.nativeEvent, onDrop);
      },
      onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
        if (!drag.isActive() && event.isPrimary && !event.buttons) {
          figureRef.current?.pointer?.("move", { x: event.clientX, y: event.clientY });
        }
      },
      onDoubleClick(event: React.MouseEvent<HTMLDivElement>) {
        event.preventDefault();
        if (drag.canDoubleClick()) onDoubleClick();
      },
    },
  };
}
