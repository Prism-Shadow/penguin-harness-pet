import { useId, useSyncExternalStore } from "react";
import { Button, Slider } from "@prismshadow/penguin-ui";
import type { PetLanguage } from "./types.js";

const MIN = 50;
const MAX = 200;
const CHANGE = "penguin:pet-size-change";
const volatileSizes = new Map<string, number>();

// Size follows this display, not the pet's server-side identity or chat session.
function readSize(key: string) {
  const unsaved = volatileSizes.get(key);
  if (unsaved !== undefined) return unsaved;
  try {
    const value = Number(localStorage.getItem(key));
    if (Number.isFinite(value) && value >= MIN && value <= MAX) return value;
  } catch {
    // Browsers can block persistence even in a same-origin frame.
  }
  return 100;
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener("storage", listener);
  };
}

export function usePetSize(petId: string) {
  const key = "penguin.pet.size." + petId;
  const size = useSyncExternalStore(
    subscribe,
    () => readSize(key),
    () => 100,
  );
  const change = (value: number) => {
    try {
      if (value === 100) localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
      volatileSizes.delete(key);
    } catch {
      volatileSizes.set(key, value);
    }
    window.dispatchEvent(new Event(CHANGE));
  };
  return { size, change };
}

const sizeStyles = `
  [data-pet-size] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: "label reset" "slider slider";
    align-items: center;
    min-width: 0;
    column-gap: 10px;
    font-variant-numeric: tabular-nums;
  }
  [data-pet-size-track] {
    grid-area: slider;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    min-height: 30px;
  }
  @container pet-habits (300px <= width < 600px) {
    [data-pet-preferences] [data-pet-size] {
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-areas: "label slider reset";
      column-gap: 12px;
    }
  }
`;

export function PetSizeControl({ petId, language }: { petId: string; language: PetLanguage }) {
  const { size, change } = usePetSize(petId);
  const id = useId();
  return (
    <div data-pet-size>
      <style>{sizeStyles}</style>
      <label className="text-xs font-medium text-fg" htmlFor={id} style={{ gridArea: "label" }}>
        {language === "zh" ? "宠物大小" : "Pet size"}
      </label>
      <div data-pet-size-track>
        <Slider id={id} min={MIN} max={MAX} step={5} unit="%" value={size} onChange={change} />
      </div>
      <div style={{ gridArea: "reset" }}>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          disabled={size === 100}
          onClick={() => change(100)}
        >
          {language === "zh" ? "重置" : "Reset"}
        </Button>
      </div>
    </div>
  );
}
