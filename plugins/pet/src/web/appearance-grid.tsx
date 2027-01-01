import { useState, type KeyboardEvent } from "react";
import { GlyphIcon, ICONS } from "@prismshadow/penguin-ui";
import { PenguinPreview } from "./penguin-preview.js";

interface Appearance {
  id: string;
  name: string;
  status: string;
  thumbnail?: string;
  needsDownload?: boolean;
  engine?: string;
}

const styles = `
  [data-pet-appearances] { container: pet-appearances / inline-size; }
  [data-pet-appearances] [role=listbox] {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  [data-pet-appearances] [role=option] {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 20px 8px 8px;
    background: var(--ui-surface);
    color: var(--ui-fg);
    text-align: start;
    border-radius: 12px;
    border: 1px solid var(--ui-line);
    cursor: pointer;
  }
  [data-pet-appearances] [role=option][aria-selected=false]:enabled:hover {
    background: var(--ui-surface-muted);
    border-color: var(--ui-line-emphasis);
  }
  [data-pet-appearances] [role=option][aria-selected=true] {
    border-color: var(--ui-accent);
    box-shadow: inset 0 0 0 1px var(--ui-accent);
    background: var(--ui-accent-muted);
  }
  [data-pet-appearances] [role=option]:focus-visible {
    outline: 2px solid var(--ui-accent);
    outline-offset: 2px;
  }
  [data-pet-appearances] [role=option]:disabled { cursor: default; opacity: .65; }
  [data-pet-portrait] {
    display: grid;
    place-items: center;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    flex: none;
    width: 52px;
    height: 52px;
    color: var(--ui-fg-muted);
  }
  [data-pet-portrait] > * { max-width: 100%; max-height: 100%; }
  [data-pet-initial] {
    display: grid;
    place-items: center;
    width: 80%;
    aspect-ratio: 1;
    border-radius: 50%;
    font-size: 1.125rem;
    font-weight: 500;
  }
  [data-pet-choice-text] { display: grid; gap: 4px; min-width: 0; overflow-wrap: anywhere; }
  [data-pet-choice-name] { font-size: .875rem; font-weight: 500; line-height: 1.3; }
  [data-pet-choice-status] {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--ui-fg-muted);
    font-size: .75rem;
    line-height: 1.35;
  }
  [data-pet-choice-check] {
    position: absolute;
    top: 6px;
    right: 6px;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    color: var(--ui-accent-fg);
    background: var(--ui-accent);
  }
  @container pet-appearances (width < 600px) {
    [data-pet-appearances] [role=listbox] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @container pet-appearances (400px <= width < 680px) {
    [data-pet-appearances] [role=option] { gap: 6px; }
    [data-pet-portrait] { width: 44px; height: 44px; }
  }
  @container pet-appearances (width < 400px) {
    [data-pet-appearances] [role=option] { padding: 8px 4px; gap: 4px; flex-direction: column; }
    [data-pet-choice-text] { justify-items: center; text-align: center; gap: 2px; }
    [data-pet-portrait] { width: 40px; height: 40px; }
  }
`;

const tones = ["info", "done", "success", "attention"];

function Portrait({ item, index }: { item: Appearance; index: number }) {
  const [failed, setFailed] = useState(false);
  if (item.id === "penguin") return <PenguinPreview size={52} />;
  if (item.thumbnail && !failed) {
    return (
      <img
        alt=""
        src={item.thumbnail}
        onError={() => setFailed(true)}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
    );
  }
  if (item.id === "custom" || item.id === "none") {
    return <GlyphIcon d={item.id === "custom" ? ICONS.folder : ICONS.eyeOff} size={22} />;
  }
  const tone = tones[index % tones.length];
  return (
    <span
      data-pet-initial
      style={{ color: `var(--ui-tone-${tone}-fg)`, background: `var(--ui-tone-${tone}-bg)` }}
    >
      {Array.from(item.name)[0]}
    </span>
  );
}

export function AppearanceGrid({
  label,
  items,
  selected,
  disabled,
  onChoose,
}: {
  label: string;
  items: Appearance[];
  selected: string;
  disabled: boolean;
  onChoose(id: string): void;
}) {
  const focusIndex = Math.max(
    0,
    items.findIndex((item) => item.id === selected),
  );

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!event.key.startsWith("Arrow") && event.key !== "Home" && event.key !== "End") return;
    const options = Array.from(event.currentTarget.parentElement!.querySelectorAll("button"));
    const firstRow = options[0]!.offsetTop;
    const columns = options.filter((option) => option.offsetTop === firstRow).length;
    const next: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      Home: 0,
      End: items.length - 1,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    options[target]?.focus();
    if (items[target]) onChoose(items[target].id);
  }

  return (
    <div data-pet-appearances>
      <style>{styles}</style>
      <div role="listbox" aria-label={label} aria-disabled={disabled}>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={item.id === selected}
            title={[item.name, item.engine, item.status].filter(Boolean).join(" · ")}
            tabIndex={index === focusIndex ? 0 : -1}
            disabled={disabled}
            onClick={() => onChoose(item.id)}
            onKeyDown={(event) => navigate(event, index)}
          >
            <span aria-hidden="true" data-pet-portrait>
              <Portrait key={item.thumbnail} item={item} index={index} />
            </span>
            <span data-pet-choice-text>
              <span data-pet-choice-name>{item.name}</span>
              <span data-pet-choice-status>
                {item.needsDownload && <GlyphIcon d={ICONS.download} size={12} />}
                {item.status}
              </span>
            </span>
            {item.id === selected && (
              <span data-pet-choice-check aria-hidden="true">
                <GlyphIcon d={ICONS.check} size={12} />
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
