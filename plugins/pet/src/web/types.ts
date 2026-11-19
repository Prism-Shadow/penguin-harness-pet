/**
 * Shared types between the pet stage layer (`stage-layer.tsx`) and the React dialog / menu
 * components (`panel.tsx`).
 */

export type RoamArea = "page" | "lower" | "dock" | "spot";
export type TalkFreq = "off" | "rare" | "normal" | "chatty";
export type PetLanguage = "zh" | "en";

/** Snapshot of everything the dialog and the context menu read. */
export interface PanelState {
  name: string;
  fullness: number;
  food: number;
  coins: number;
  doing: string;
  resting: boolean;
  area: RoamArea;
  talk: TalkFreq;
  language: PetLanguage;
  /** Whether today's sign-in reward has already been taken. */
  checkedInToday: boolean;
  /** Consecutive days signed in (including today once taken, or the streak that continues today). */
  streak: number;
  dialogOpen: boolean;
  /** Screen position for the right-click context menu; `null` = closed. */
  menuAt: { x: number; y: number } | null;
}

export interface PanelCallbacks {
  onFeed(): void;
  onBuyFood(): void;
  onCheckIn(): void;
  onChat(): void;
  onToggleRest(): void;
  onAreaChange(area: RoamArea): void;
  onTalkChange(talk: TalkFreq): void;
  onOpenSettings(): void;
  onCloseDialog(): void;
  onCloseMenu(): void;
}
