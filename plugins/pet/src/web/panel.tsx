/**
 * The pet's settings dialog and right-click context menu, rendered directly inside the Web App's
 * React tree using `@prismshadow/penguin-ui` components.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Menu,
  MenuItem,
  MenuSeparator,
  Modal,
  PrefRow,
  ProgressBar,
  Select,
  StatTile,
  ToggleRow,
  menuPanelClass,
} from "@prismshadow/penguin-ui";
import type { PanelCallbacks, PanelState, PetLanguage, RoamArea, TalkFreq } from "./types.js";
import { AgentCard, AppearanceCard, DangerZoneCard } from "./settings-cards.js";
import { dayWindow, formatTokens, heatLevel, readDailyUsage, type DayUsage } from "./usage.js";

/* ---------- copy ---------- */

const COPY = {
  zh: {
    dialogSubtitle: "设置",
    statusTitle: "状态",
    fullnessLabel: "饱食度",
    pantryLabel: "口粮",
    pantryUnit: "份",
    coinsLabel: "代币",
    coinsHint: "1M Token = 1 币",
    feedBtn: "喂食 (+20)",
    feedEmpty: "口粮不足",
    shopTitle: "商店",
    kibbleTitle: "口粮 × 2",
    kibbleDesc: "+20 饱食度 / 份 · 1 币",
    buyBtn: "购买 (1 币)",
    buyShort: "余额不足",
    checkinTitle: "每日签到",
    checkinBtn: "签到 (+1 口粮)",
    checkedInBtn: "已签到",
    streakUnit: (n: number) => `连续 ${n} 天`,
    usageTitle: "Token 用量",
    usageSub: (weeks: number) => `近 ${weeks} 周 · 1M = 1 币`,
    usageTotal: (tokens: string) => `共 ${tokens}`,
    usageLess: "少",
    usageMore: "多",
    habitTitle: "习惯",
    visibleLabel: "桌面显示",
    followShared: (val: string) => `跟随共享（${val}）`,
    applyShared: "设为共享默认",
    sharedBadge: "共享",
    areaLabel: "活动范围",
    talkLabel: "主动说话",
    areas: {
      page: "全屏",
      lower: "下半屏",
      dock: "底部边缘",
      spot: "原地",
    } satisfies Record<RoamArea, string>,
    talks: {
      off: "关闭",
      rare: "偶尔",
      normal: "正常",
      chatty: "频繁",
    } satisfies Record<TalkFreq, string>,
    moods: {
      idle: "空闲",
      walk: "漫步",
      sit: "小憩",
      sleep: "睡眠",
      eat: "进食",
    } as Record<string, string>,
    menuFeed: (food: number) => `喂食（${food}）`,
    menuChat: "对话…",
    menuRest: "休息",
    menuWake: "唤醒",
    menuSettings: "设置…",
  },
  en: {
    dialogSubtitle: "Settings",
    statusTitle: "Status",
    fullnessLabel: "Fullness",
    pantryLabel: "Food",
    pantryUnit: "portions",
    coinsLabel: "Coins",
    coinsHint: "1M Tokens = 1 coin",
    feedBtn: "Feed (+20)",
    feedEmpty: "No food",
    shopTitle: "Shop",
    kibbleTitle: "Food × 2",
    kibbleDesc: "+20 fullness each · 1 coin",
    buyBtn: "Buy (1 coin)",
    buyShort: "Need 1 coin",
    checkinTitle: "Check-in",
    checkinBtn: "Check in (+1)",
    checkedInBtn: "Checked in",
    streakUnit: (n: number) => `${n}d streak`,
    usageTitle: "Token Usage",
    usageSub: (weeks: number) => `Last ${weeks}w · 1M = 1 coin`,
    usageTotal: (tokens: string) => `${tokens} total`,
    usageLess: "Less",
    usageMore: "More",
    habitTitle: "Habits",
    visibleLabel: "Show on desktop",
    followShared: (val: string) => `Shared (${val})`,
    applyShared: "Set as shared default",
    sharedBadge: "Shared",
    areaLabel: "Roam area",
    talkLabel: "Chatter",
    areas: {
      page: "Whole page",
      lower: "Lower half",
      dock: "Bottom edge",
      spot: "Stay in place",
    } satisfies Record<RoamArea, string>,
    talks: {
      off: "Off",
      rare: "Rare",
      normal: "Normal",
      chatty: "Frequent",
    } satisfies Record<TalkFreq, string>,
    moods: {
      idle: "Idle",
      walk: "Walking",
      sit: "Sitting",
      sleep: "Sleeping",
      eat: "Eating",
    } as Record<string, string>,
    menuFeed: (food: number) => `Feed (${food})`,
    menuChat: "Chat…",
    menuRest: "Rest",
    menuWake: "Wake",
    menuSettings: "Settings…",
  },
} as const;

type Copy = (typeof COPY)[PetLanguage];

const AREA_KEYS: readonly RoamArea[] = ["page", "lower", "dock", "spot"];
const TALK_KEYS: readonly TalkFreq[] = ["off", "rare", "normal", "chatty"];

/* ---------- cards ---------- */

export function CheckInCard({
  state,
  copy,
  onCheckIn,
}: {
  state: PanelState;
  copy: Copy;
  onCheckIn(): void;
}) {
  return (
    <Card padding="md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-fg-muted">{copy.checkinTitle}</span>
          {state.streak > 0 && <Badge tone="info">{copy.streakUnit(state.streak)}</Badge>}
          {state.petCount > 1 && <Badge tone="neutral">{copy.sharedBadge}</Badge>}
        </div>
        <Button
          variant={state.checkedInToday ? "secondary" : "primary"}
          size="sm"
          disabled={state.checkedInToday}
          onClick={onCheckIn}
        >
          {state.checkedInToday ? copy.checkedInBtn : copy.checkinBtn}
        </Button>
      </div>
    </Card>
  );
}

const HEAT_CELL_BG: Readonly<Record<0 | 1 | 2 | 3 | 4, string>> = {
  0: "color-mix(in srgb, var(--ui-fg, #111827) 8%, transparent)",
  1: "color-mix(in srgb, var(--ui-accent, #111827) 25%, transparent)",
  2: "color-mix(in srgb, var(--ui-accent, #111827) 50%, transparent)",
  3: "color-mix(in srgb, var(--ui-accent, #111827) 75%, transparent)",
  4: "var(--ui-accent, #111827)",
};

const USAGE_WEEKS = 24;

export function UsageGraph({
  days,
  copy,
  weeksCount = USAGE_WEEKS,
}: {
  days: readonly DayUsage[];
  copy: Copy;
  weeksCount?: number;
}) {
  const busiest = days.reduce((max, d) => (d.tokens > max ? d.tokens : max), 0);
  const total = days.reduce((sum, d) => sum + d.tokens, 0);
  const weeks: DayUsage[][] = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }
  return (
    <Card padding="md" className="space-y-3">
      <CardHeader
        title={copy.usageTitle}
        description={copy.usageSub(weeksCount)}
        actions={<Badge tone="neutral">{copy.usageTotal(formatTokens(total))}</Badge>}
      />
      <div className="overflow-x-auto pb-0.5">
        <div
          data-pet-usage-heatmap
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${Math.max(1, weeks.length)}, minmax(10px, 1fr))`,
            gap: "3px",
            width: "100%",
            maxWidth: `${Math.max(1, weeks.length) * 17 - 3}px`,
          }}
        >
          {weeks.map((week, wi) => (
            <div
              key={week[0]?.day ?? wi}
              style={{
                display: "grid",
                gridTemplateRows: "repeat(7, minmax(0, 1fr))",
                gap: "3px",
              }}
            >
              {Array.from({ length: 7 }, (_, di) => {
                const entry = week[di];
                if (!entry) {
                  return (
                    <span
                      key={di}
                      style={{
                        display: "block",
                        width: "100%",
                        aspectRatio: "1 / 1",
                        borderRadius: "2px",
                      }}
                    />
                  );
                }
                const level = heatLevel(entry.tokens, busiest);
                return (
                  <span
                    key={entry.day}
                    title={`${entry.day}: ${formatTokens(entry.tokens)}`}
                    style={{
                      display: "block",
                      width: "100%",
                      aspectRatio: "1 / 1",
                      borderRadius: "2px",
                      backgroundColor: HEAT_CELL_BG[level],
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div
        className="flex items-center justify-end gap-1.5 text-fg-muted"
        style={{ fontSize: "11px" }}
      >
        <span>{copy.usageLess}</span>
        {([0, 1, 2, 3, 4] as const).map((level) => (
          <span
            key={level}
            style={{
              display: "inline-block",
              width: "10px",
              height: "10px",
              borderRadius: "2px",
              backgroundColor: HEAT_CELL_BG[level],
            }}
          />
        ))}
        <span>{copy.usageMore}</span>
      </div>
    </Card>
  );
}

export function UsageCard({
  open,
  copy,
  weeks = USAGE_WEEKS,
}: {
  open: boolean;
  copy: Copy;
  weeks?: number;
}) {
  const [days, setDays] = useState<DayUsage[]>(() => dayWindow(weeks));
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDays(dayWindow(weeks));
    readDailyUsage(weeks).then(
      (loaded) => {
        if (!cancelled) setDays(loaded);
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [open, weeks]);
  return <UsageGraph days={days} copy={copy} weeksCount={weeks} />;
}

export function StatusCard({
  state,
  copy,
  onFeed,
}: {
  state: PanelState;
  copy: Copy;
  onFeed(): void;
}) {
  const moodText = copy.moods[state.doing] ?? state.doing;
  const meterTone = state.fullness <= 20 ? "danger" : state.fullness <= 45 ? "attention" : "accent";
  return (
    <Card padding="md" className="space-y-3">
      <CardHeader
        title={copy.statusTitle}
        actions={<Badge tone={state.resting ? "neutral" : "info"}>{moodText}</Badge>}
      />
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-fg-muted">{copy.fullnessLabel}</span>
          <span className="font-mono font-medium text-fg">{state.fullness} / 100</span>
        </div>
        <ProgressBar value={state.fullness} max={100} tone={meterTone} label={copy.fullnessLabel} />
      </div>
      <div className="grid grid-cols-2 gap-3 pt-1">
        <StatTile label={copy.pantryLabel} value={`${state.food} ${copy.pantryUnit}`} />
        <StatTile label={copy.coinsLabel} value={state.coins.toFixed(2)} detail={copy.coinsHint} />
      </div>
      <div className="flex justify-end pt-1">
        <Button
          variant="primary"
          size="sm"
          disabled={state.food < 1 || state.fullness >= 100}
          onClick={onFeed}
        >
          {state.food < 1 ? copy.feedEmpty : copy.feedBtn}
        </Button>
      </div>
    </Card>
  );
}

export function ShopCard({
  state,
  copy,
  onBuyFood,
}: {
  state: PanelState;
  copy: Copy;
  onBuyFood(): void;
}) {
  const canBuy = state.coins >= 1;
  return (
    <Card padding="md" className="space-y-3">
      <CardHeader
        title={copy.shopTitle}
        actions={state.petCount > 1 ? <Badge tone="neutral">{copy.sharedBadge}</Badge> : undefined}
      />
      <div
        className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2.5"
        style={{ backgroundColor: "var(--ui-inset)" }}
      >
        <div className="min-w-0">
          <div className="text-xs font-medium text-fg">{copy.kibbleTitle}</div>
          <div className="text-fg-muted" style={{ fontSize: "11px" }}>
            {copy.kibbleDesc}
          </div>
        </div>
        <Button variant="secondary" size="sm" disabled={!canBuy} onClick={onBuyFood}>
          {canBuy ? copy.buyBtn : copy.buyShort}
        </Button>
      </div>
    </Card>
  );
}

export function HabitCard({
  state,
  copy,
  onAreaChange,
  onTalkChange,
  onSharedHabitChange,
  onVisibleChange,
}: {
  state: PanelState;
  copy: Copy;
  onAreaChange(area: RoamArea | "shared"): void;
  onTalkChange(talk: TalkFreq | "shared"): void;
  onSharedHabitChange(patch: { area?: RoamArea; talk?: TalkFreq }): void;
  onVisibleChange(visible: boolean): void;
}) {
  const hasOverride = !state.inheritsArea || !state.inheritsTalk;
  return (
    <Card padding="md" className="space-y-1">
      <CardHeader
        title={copy.habitTitle}
        actions={
          hasOverride ? (
            <Button
              variant="link"
              size="sm"
              onClick={() => onSharedHabitChange({ area: state.area, talk: state.talk })}
            >
              {copy.applyShared}
            </Button>
          ) : undefined
        }
      />
      <div className="divide-y divide-line-muted">
        <ToggleRow
          label={copy.visibleLabel}
          checked={state.visible}
          onChange={onVisibleChange}
        />
        <PrefRow label={copy.areaLabel}>
          <div className="w-48">
            <Select
              value={state.inheritsArea ? "shared" : state.area}
              onChange={(e) => onAreaChange(e.target.value as RoamArea | "shared")}
              aria-label={copy.areaLabel}
              size="sm"
            >
              <option value="shared">{copy.followShared(copy.areas[state.sharedArea])}</option>
              {AREA_KEYS.map((value) => (
                <option key={value} value={value}>
                  {copy.areas[value]}
                </option>
              ))}
            </Select>
          </div>
        </PrefRow>
        <PrefRow label={copy.talkLabel}>
          <div className="w-48">
            <Select
              value={state.inheritsTalk ? "shared" : state.talk}
              onChange={(e) => onTalkChange(e.target.value as TalkFreq | "shared")}
              aria-label={copy.talkLabel}
              size="sm"
            >
              <option value="shared">{copy.followShared(copy.talks[state.sharedTalk])}</option>
              {TALK_KEYS.map((value) => (
                <option key={value} value={value}>
                  {copy.talks[value]}
                </option>
              ))}
            </Select>
          </div>
        </PrefRow>
      </div>
    </Card>
  );
}

export function PetDialog({ state, callbacks }: { state: PanelState; callbacks: PanelCallbacks }) {
  const copy = COPY[state.language] ?? COPY.zh;
  return (
    <Modal
      open={state.dialogOpen}
      onClose={callbacks.onCloseDialog}
      title={`${state.name} · ${copy.dialogSubtitle}`}
      widthClass="sm:max-w-lg"
    >
      <div className="space-y-3">
        <CheckInCard state={state} copy={copy} onCheckIn={callbacks.onCheckIn} />
        <UsageCard open={state.dialogOpen} copy={copy} />
        <StatusCard state={state} copy={copy} onFeed={callbacks.onFeed} />
        <ShopCard state={state} copy={copy} onBuyFood={callbacks.onBuyFood} />
        <HabitCard
          state={state}
          copy={copy}
          onAreaChange={callbacks.onAreaChange}
          onTalkChange={callbacks.onTalkChange}
          onSharedHabitChange={callbacks.onSharedHabitChange}
          onVisibleChange={callbacks.onVisibleChange}
        />
        <AppearanceCard
          state={state}
          open={state.dialogOpen}
          onFigureChange={callbacks.onFigureChange}
        />
        <AgentCard
          state={state}
          open={state.dialogOpen}
          onAgentChange={callbacks.onAgentChange}
        />
        <DangerZoneCard
          state={state}
          open={state.dialogOpen}
          onCleaned={callbacks.onCleaned}
        />
      </div>
    </Modal>
  );
}

export function PetMenu({ state, callbacks }: { state: PanelState; callbacks: PanelCallbacks }) {
  const at = state.menuAt;
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!at) {
      setPos(null);
      return;
    }
    const el = menuRef.current;
    const w = el?.offsetWidth ?? 180;
    const h = el?.offsetHeight ?? 160;
    const pad = 8;
    const left = Math.max(pad, Math.min(window.innerWidth - w - pad, at.x));
    const top = Math.max(pad, Math.min(window.innerHeight - h - pad, at.y));
    setPos({ left, top });
  }, [at]);

  useEffect(() => {
    if (!at) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        callbacks.onCloseMenu();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") callbacks.onCloseMenu();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [at, callbacks]);

  if (!at) return null;
  const copy = COPY[state.language] ?? COPY.zh;

  return (
    <div
      ref={menuRef}
      data-pet-menu
      className="pointer-events-auto fixed z-50"
      style={{
        position: "fixed",
        pointerEvents: "auto",
        zIndex: 50,
        left: `${(pos ?? { left: at.x }).left}px`,
        top: `${(pos ?? { top: at.y }).top}px`,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Menu density="sm" className={`${menuPanelClass} w-44`}>
        <MenuItem
          label={copy.menuFeed(state.food)}
          disabled={state.food < 1}
          onSelect={() => {
            callbacks.onCloseMenu();
            callbacks.onFeed();
          }}
        />
        <MenuItem
          label={copy.menuChat}
          onSelect={() => {
            callbacks.onCloseMenu();
            callbacks.onChat();
          }}
        />
        <MenuItem
          label={state.resting ? copy.menuWake : copy.menuRest}
          onSelect={() => {
            callbacks.onCloseMenu();
            callbacks.onToggleRest();
          }}
        />
        <MenuSeparator />
        <MenuItem
          label={copy.menuSettings}
          onSelect={() => {
            callbacks.onCloseMenu();
            callbacks.onOpenSettings();
          }}
        />
      </Menu>
    </div>
  );
}

export { COPY as PET_COPY };
