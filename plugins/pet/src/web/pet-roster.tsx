import { useState } from "react";
import { Button, GlyphIcon, ICONS, Pill, Select, Text } from "@prismshadow/penguin-ui";
import { ENGINE_META, MODELS_API } from "./model-client.js";
import { displayNameForPet, type PetRecord } from "./multi-pet.js";
import { PET_COPY } from "./panel.js";
import { PenguinPreview } from "./penguin-preview.js";
import type { PetLanguage } from "./types.js";

const labels = {
  en: { title: "My pets", add: "New pet", hidden: "Hidden", choose: "Switch pet" },
  zh: { title: "我的宠物", add: "新建宠物", hidden: "已隐藏", choose: "切换宠物" },
};

const rosterStyles = `
  [data-pet-workbench] { container: pet-page / inline-size; }
  [data-pet-columns] {
    display: grid;
    grid-template-columns: clamp(148px, 20%, 216px) minmax(0, 1fr);
    align-items: start;
    gap: clamp(16px, 2.4cqi, 28px);
  }
  [data-pet-detail] { padding-bottom: min(36dvh, 330px); }
  [data-care-row] { padding-block: 10px; }
  [data-care-row]+[data-care-row] { border-top: 1px solid var(--ui-line-muted); }
  @container pet-overview (380px <= width < 636px) {
    [data-pet-care], [data-pet-habits] { padding: 12px 14px; }
    [data-care-rows] { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); }
    [data-care-row] { padding: 0; flex-direction: column; text-align: center; }
    [data-care-row]+[data-care-row] { border-top: 0; border-inline-start: 1px solid var(--ui-line-muted); }
    [data-care-icon] { display: none; }
    [data-care-value] { justify-content: center; gap: 4px; }
    [data-care-info] { min-height: 38px; }
    [data-pet-habits] [data-pet-size] { gap: 0; }
  }
  [data-pet-sidebar] {
    position: sticky;
    top: 0;
    display: grid;
    grid-template-columns: minmax(0,1fr);
    gap: 14px;
    padding-inline-end: clamp(12px, 1.8cqi, 22px);
    border-inline-end: 1px solid var(--ui-line-muted);
    min-height: min(24rem, 65dvh);
    align-content: start;
  }
  [data-pet-sidebar] [data-pet-new-btn] { width: 100%; }
  [data-pet-list] {
    display: grid;
    gap: 4px;
    grid-template-columns: minmax(0,1fr);
    max-height: max(8rem, calc(100dvh - 210px));
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  [data-pet-switch] {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 9px 8px;
    text-align: start;
    border-radius: 12px;
    cursor: pointer;
  }
  [data-pet-switch]:hover { background: var(--ui-surface-muted); }
  [data-pet-switch][aria-pressed=true] {
    background: color-mix(in srgb, currentColor 7%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 9%, transparent);
  }
  [data-pet-switch]:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: -2px; }
  [data-pet-compact] { display: none; }
  @container pet-page (max-width: 580px) {
    [data-pet-columns] { grid-template-columns: minmax(0,1fr); }
    [data-pet-sidebar] {
      position: static;
      min-height: 0;
      grid-template-columns: minmax(0,1fr) auto;
      align-items: center;
      padding: 0;
      border: 0;
      gap: 8px;
    }
    [data-pet-list], [data-pet-sidebar-title] { display: none; }
    [data-pet-compact] { display: block; min-width: 0; }
  }
`;

export function PetAvatar({ pet, name, size }: { pet: PetRecord; name: string; size: number }) {
  const [broken, setBroken] = useState("");
  const figure = pet.figure;
  const url =
    figure?.driver === ENGINE_META.coopanion.driver && figure.modelId?.trim()
      ? `${MODELS_API}/preview?model=${encodeURIComponent(figure.modelId)}`
      : "";
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-muted"
      style={{ width: size, height: size }}
    >
      {figure?.driver === "builtin" ? (
        <PenguinPreview size={size - 4} />
      ) : url && url !== broken ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          onError={() => setBroken(url)}
          style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "bottom" }}
        />
      ) : (
        <Text variant="label">{Array.from(name)[0]}</Text>
      )}
    </span>
  );
}

export function PetRoster({
  pets,
  language,
  selected,
  disabled,
  onCreate,
  onSelect,
}: {
  pets: PetRecord[];
  language: PetLanguage;
  selected: string;
  disabled: boolean;
  onCreate(): void;
  onSelect(id: string): void;
}) {
  const copy = labels[language];
  const moods = PET_COPY[language].moods;
  const rows = pets.map((pet) => ({
    pet,
    name: displayNameForPet(pet, language),
    status: pet.visible === false ? copy.hidden : (moods[pet.mood?.doing ?? "idle"] ?? moods.idle),
  }));
  return (
    <nav
      aria-label={copy.title}
      data-pet-sidebar
      data-pet-roster={pets.length > 1 ? "" : undefined}
    >
      <style>{rosterStyles}</style>
      <div data-pet-sidebar-title className="flex items-center justify-between gap-2">
        <Text variant="label">{copy.title}</Text>
        <Pill>{pets.length}</Pill>
      </div>
      <div data-pet-compact>
        <Select
          aria-label={copy.choose}
          size="sm"
          value={selected}
          onChange={(e) => onSelect(e.target.value)}
        >
          {rows.map(({ pet, name }) => (
            <option key={pet.id} value={pet.id}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <Button
        variant="primary"
        size="sm"
        leading={<GlyphIcon d={ICONS.plus} size={15} />}
        data-pet-new-btn
        disabled={disabled}
        onClick={onCreate}
      >
        {copy.add}
      </Button>
      <div data-pet-list>
        {rows.map(({ pet, name, status }) => (
          <button
            type="button"
            data-pet-switch
            key={pet.id}
            aria-pressed={selected === pet.id}
            title={[name, pet.agentId].filter(Boolean).join(" · ")}
            onClick={() => onSelect(pet.id)}
          >
            <PetAvatar pet={pet} name={name} size={36} />
            <span className="flex min-w-0 flex-col gap-1">
              <span className="truncate text-sm font-medium">{name}</span>
              <Text variant="caption">{status}</Text>
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}
