import { useState } from "react";
import { Button, GlyphIcon, ICONS, Pill, Select, Text } from "@prismshadow/penguin-ui";
import { ENGINE_META, MODELS_API } from "./model-client.js";
import { displayNameForPet, type PetRecord } from "./multi-pet.js";
import { PET_COPY } from "./panel.js";
import { PenguinPreview } from "./penguin-preview.js";
import type { PetLanguage } from "./types.js";

const labels = {
  en: {
    title: "My pets",
    add: "New pet",
    hidden: "Hidden",
    choose: "Switch pet",
    show: "Show",
    hide: "Hide",
    noFigure: "No appearance",
  },
  zh: {
    title: "我的宠物",
    add: "新建宠物",
    hidden: "已隐藏",
    choose: "切换宠物",
    show: "显示",
    hide: "隐藏",
    noFigure: "无形象",
  },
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
  [data-pet-profile], [data-pet-identity], [data-pet-presence], [data-pet-row], [data-pet-switch], [data-pet-eye] {
    display: flex;
    align-items: center;
    min-width: 0;
  }
  [data-pet-profile] { flex-wrap: wrap; gap: 12px; justify-content: space-between; }
  [data-pet-identity] { gap: clamp(10px, 1.6cqi, 18px); flex: 1 1 12rem; }
  [data-pet-identity] h1 { font-size: clamp(1.25rem, 2.6cqi, 1.65rem); font-weight: 600; line-height: 1.25; margin: 0; overflow-wrap:anywhere; }
  [data-pet-presence] { font-size: .8125rem; color: var(--ui-fg-muted); margin-top: 5px; gap: 7px; }
  [data-pet-presence]::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex: none; }
  [data-pet-presence=shown]::before { background: #22ae87; }
  [data-pet-scene] {
    width: clamp(68px, 9cqi, 92px);
    aspect-ratio: 1.22;
    position: relative;
    isolation: isolate;
    border-radius: 18px;
    background: linear-gradient(160deg,color-mix(in srgb, #4ab7cc 36%,var(--ui-surface)),color-mix(in srgb, #88e3c1 15%,var(--ui-surface)));
  }
  [data-pet-scene] > * { max-height: 100%; max-width:100%; }
  [data-pet-scene] > svg:first-child { position: absolute; inset: 0; z-index: -1; width: 100%; height: 100%; }
  [data-pet-row] { border-radius: 12px; padding-inline-end: 4px; }
  [data-pet-switch] { flex: 1; gap: 9px; padding: 9px 4px 9px 8px; text-align: start; border-radius: 12px; cursor: pointer; }
  [data-pet-row]:hover { background: var(--ui-surface-muted); }
  [data-pet-row]:has([aria-pressed=true]) {
    background: color-mix(in srgb, #18a69a 10%, var(--ui-surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, #18a69a 30%, transparent);
  }
  [data-pet-eye] { justify-content:center; color: var(--ui-fg-muted); border-radius: 8px; width: 28px; height:32px; cursor: pointer; }
  [data-pet-eye]:enabled:hover { color:var(--ui-fg); background:var(--ui-surface); }
  [data-pet-eye]:disabled { opacity: .6; cursor: default; }
  [data-pet-switch]:focus-visible, [data-pet-eye]:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: -2px; }
  @container pet-page (max-width: 870px) {
    [data-pet-switch] { gap: 5px; padding-inline: 5px 0; }
    [data-pet-eye] { width: 24px; }
    [data-pet-actions] { gap: 4px; }
    [data-pet-identity] { flex-basis: 11rem; }
  }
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

export function PetAvatar({
  pet,
  name,
  size,
  portrait = false,
}: {
  portrait?: boolean;
  pet: PetRecord;
  name: string;
  size: number;
}) {
  const [broken, setBroken] = useState("");
  const figure = pet.figure;
  const url =
    figure?.driver === ENGINE_META.coopanion.driver && figure.modelId?.trim()
      ? `${MODELS_API}/preview?model=${encodeURIComponent(figure.modelId)}`
      : "";
  return (
    <span
      aria-hidden="true"
      data-pet-scene={portrait ? "" : undefined}
      className={
        "flex shrink-0 items-center justify-center overflow-hidden " +
        (portrait ? "" : "rounded-lg border border-line bg-surface-muted")
      }
      style={portrait ? undefined : { width: size, height: size }}
    >
      {portrait && (figure?.driver === "builtin" || (url && url !== broken)) && (
        <svg viewBox="0 0 100 82" preserveAspectRatio="none">
          <circle cx="78" cy="19" r="9" fill="#fff1ba" />
          <path d="M0 64V45L16 26L45 58L82 36L100 51V82H0Z" fill="#4fa4bb" opacity=".5" />
          <path d="M5 39L16 26L29 40L20 36L16 40L12 36Z" fill="#fff" opacity=".85" />
          <path d="M0 56 Q22 48 49 62 T100 49 V82H0Z" fill="#e9ffff" opacity=".7" />
          <path d="M0 65 Q33 74 62 61 T100 64 V82H0Z" fill="#fff" opacity=".8" />
          <ellipse cx="50" cy="73" rx="27" ry="4" fill="#32718c" opacity=".18" />
        </svg>
      )}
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
        <span
          style={{
            fontSize: portrait ? "1.5rem" : ".875rem",
            fontWeight: 600,
            background: "var(--ui-tone-info-bg)",
            color: "var(--ui-tone-info-fg)",
            display: "grid",
            placeItems: "center",
            width: portrait ? "56%" : "100%",
            aspectRatio: "1",
            borderRadius: "50%",
          }}
        >
          {Array.from(name)[0]}
        </span>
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
  onVisibility,
}: {
  pets: PetRecord[];
  language: PetLanguage;
  selected: string;
  disabled: boolean;
  onCreate(): void;
  onSelect(id: string): void;
  onVisibility(id: string, visible: boolean): void;
}) {
  const copy = labels[language];
  const moods = PET_COPY[language].moods;
  const rows = pets.map((pet) => ({
    pet,
    name: displayNameForPet(pet, language),
    status:
      pet.figure?.driver === "none"
        ? copy.noFigure
        : pet.visible === false
          ? copy.hidden
          : (moods[pet.mood?.doing ?? "idle"] ?? moods.idle),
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
          <div data-pet-row key={pet.id}>
            <button
              type="button"
              data-pet-switch
              aria-pressed={selected === pet.id}
              title={[name, pet.agentId].filter(Boolean).join(" · ")}
              onClick={() => onSelect(pet.id)}
            >
              <PetAvatar pet={pet} name={name} size={32} />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-sm font-medium">{name}</span>
                <Text variant="caption">{status}</Text>
              </span>
            </button>
            {pet.figure?.driver !== "none" && (
              <button
                type="button"
                data-pet-eye
                disabled={disabled}
                title={(pet.visible === false ? copy.show : copy.hide) + " " + name}
                aria-label={(pet.visible === false ? copy.show : copy.hide) + " " + name}
                onClick={() => onVisibility(pet.id, pet.visible === false)}
              >
                <GlyphIcon d={pet.visible === false ? ICONS.eyeOff : ICONS.eye} size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
    </nav>
  );
}
