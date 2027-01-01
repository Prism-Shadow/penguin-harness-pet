/**
 * Shared types between the pet stage layer (`stage-layer.tsx`) and the React dialog / menu
 * components (`panel.tsx`).
 */

import type { Growth } from "./growth.js";

export type RoamArea = "page" | "lower" | "dock" | "spot";
export type TalkFreq = "off" | "rare" | "normal" | "chatty";
export type PetLanguage = "zh" | "en";

export interface PanelFigureState {
  driver?: string;
  modelId?: string;
  pack?: string;
  characterName?: string;
  characterAbout?: string;
  [key: string]: unknown;
}

/** Snapshot of everything the dialog and the context menu read. */
export interface PanelState {
  petId: string;
  petCount: number;
  visible: boolean;
  name: string;
  fullness: number;
  food: number;
  coins: number;
  doing: string;
  resting: boolean;
  area: RoamArea;
  talk: TalkFreq;
  sharedArea: RoamArea;
  sharedTalk: TalkFreq;
  inheritsArea: boolean;
  inheritsTalk: boolean;
  language: PetLanguage;
  /** Project + Agent currently bound to pet dialogue (absent = auto-discovered). */
  projectId?: string;
  agentId?: string;
  /** Active Live2D / figure configuration. */
  figure?: PanelFigureState;
  /** Whether today's sign-in reward has already been taken. */
  checkedInToday: boolean;
  growth: Growth;
  /** Consecutive days signed in (including today once taken, or the streak that continues today). */
  streak: number;
  /** Screen position for the right-click context menu; `null` = closed. */
  menuAt: { x: number; y: number } | null;
}

export interface PetMenuCallbacks {
  onFeed(): void;
  onChat(): void;
  onToggleRest(): void;
  onOpenWorkbench(): void;
  onCloseMenu(): void;
}
