/**
 * Shared types between the pet stage layer (`stage-layer.tsx`) and the React dialog / menu
 * components (`panel.tsx`).
 */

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
  name: string;
  fullness: number;
  food: number;
  coins: number;
  doing: string;
  resting: boolean;
  area: RoamArea;
  talk: TalkFreq;
  language: PetLanguage;
  /** Project + Agent currently bound to pet dialogue (absent = auto-discovered). */
  projectId?: string;
  agentId?: string;
  /** Active Live2D / figure configuration. */
  figure?: PanelFigureState;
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
  onFigureChange(figure: Record<string, unknown>): void;
  onAgentChange(projectId: string, agentId: string): void;
  onCleaned(nextState: Record<string, unknown>): void;
  onOpenSettings(): void;
  onCloseDialog(): void;
  onCloseMenu(): void;
}
