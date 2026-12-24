/** Pet care, desktop preferences, token usage and the stage context menu. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Button,
  Card,
  CardHeader,
  GlyphIcon,
  ICONS,
  Menu,
  MenuItem,
  MenuSeparator,
  Notice,
  Pill,
  PrefRow,
  Ring,
  Select,
  SettingsGroup,
  Text,
  menuPanelClass,
} from "@prismshadow/penguin-ui";
import { PetSizeControl } from "./pet-size-control.js";
import type { PanelState, PetLanguage, PetMenuCallbacks, RoamArea, TalkFreq } from "./types.js";
import { formatTokens, heatLevel, readDailyUsage, type DayUsage } from "./usage.js";

/* ---------- copy ---------- */

const COPY = {
  zh: {
    statusTitle: "日常照料",
    sharedCare: "口粮和代币由所有宠物共享",
    fullnessLabel: "饱食度",
    pantryLabel: "口粮",
    pantryUnit: "份",
    portion: "份",
    coinsLabel: "代币",
    coinsHint: "1M Token = 1 币",
    feedBtn: "喂食 +20",
    feedEmpty: "口粮不足",
    feedFull: "已饱",
    kibbleDesc: "每次消耗 1 份口粮",
    buyBtn: "1 币买 2 份",
    buyShort: "不足 1 币",
    checkinTitle: "每日签到",
    checkinBtn: "签到 +1",
    checkedInBtn: "今日已签",
    streakUnit: (n: number) => `连续 ${n} 天`,
    usageTitle: "Token 用量",
    usageSub: (weeks: number) => `近 ${weeks} 周`,
    usageTotal: (tokens: string) => `共 ${tokens}`,
    usageLess: "少",
    usageMore: "多",
    habitTitle: "移动与互动",
    editDefaults: "共享默认值",
    usageError: "无法加载 Token 用量。",
    retry: "重试",
    loadingUsage: "正在加载 Token 用量…",
    visibleLabel: "显示在桌面上",
    followShared: (val: string) => `跟随共享（${val}）`,
    applyShared: "设为共享默认活动范围和说话频率",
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
    menuWorkbench: "打开工作台…",
  },
  en: {
    statusTitle: "Daily care",
    sharedCare: "Food and coins are shared",
    fullnessLabel: "Fullness",
    pantryLabel: "Food",
    pantryUnit: "portions",
    portion: "portion",
    coinsLabel: "Coins",
    coinsHint: "1M tokens = 1 coin",
    feedBtn: "Feed +20",
    feedEmpty: "No food",
    feedFull: "Full",
    kibbleDesc: "Uses 1 portion",
    buyBtn: "Buy 2 (1 coin)",
    buyShort: "Need 1 coin",
    checkinTitle: "Check-in",
    checkinBtn: "Check in +1",
    checkedInBtn: "Checked in",
    streakUnit: (n: number) => `${n}d streak`,
    usageTitle: "Token usage",
    usageSub: (weeks: number) => `Last ${weeks} weeks`,
    usageTotal: (tokens: string) => `${tokens} total`,
    usageLess: "Less",
    usageMore: "More",
    habitTitle: "Movement & chat",
    editDefaults: "Shared defaults",
    usageError: "Couldn’t load token usage.",
    retry: "Retry",
    loadingUsage: "Loading token usage…",
    visibleLabel: "Show on desktop",
    followShared: (val: string) => `Shared (${val})`,
    applyShared: "Set roam and chatter as defaults",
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
    menuWorkbench: "Open workbench…",
  },
} as const;

type Copy = (typeof COPY)[PetLanguage];

const AREA_KEYS: readonly RoamArea[] = ["page", "lower", "dock", "spot"];
const TALK_KEYS: readonly TalkFreq[] = ["off", "rare", "normal", "chatty"];

/* ---------- overview sections ---------- */

function CareRow({
  icon,
  label,
  value,
  hint,
  children,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2" style={{ paddingBlock: 10 }}>
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex shrink-0 items-center justify-center" style={{ width: 26 }}>
          {icon}
        </span>
        <div style={{ overflowWrap: "anywhere" }}>
          <div className="flex flex-wrap items-center gap-2">
            <Text variant="label">{label}</Text>
            <Text variant="small" style={{ fontVariantNumeric: "tabular-nums" }}>
              {value}
            </Text>
          </div>
          <Text variant="caption" as="p">
            {hint}
          </Text>
        </div>
      </div>
      {children}
    </div>
  );
}

export function StatusCard({
  state,
  copy,
  disabled,
  onFeed,
  onCheckIn,
  onBuyFood,
}: {
  state: PanelState;
  copy: Copy;
  disabled?: boolean;
  onFeed(): void;
  onCheckIn?(): void;
  onBuyFood?(): void;
}) {
  const ringInk =
    state.fullness <= 20
      ? "text-tone-danger-fg"
      : state.fullness <= 45
        ? "text-tone-attention-fg"
        : "text-accent";
  const canFeed = state.food >= 1 && state.fullness < 100;
  const canBuy = state.coins >= 1;
  const fullness = `${state.fullness} / 100`;

  return (
    <Card as="section" padding="md" data-pet-care>
      <CardHeader
        level={2}
        title={copy.statusTitle}
        actions={state.petCount > 1 ? <Text variant="caption">{copy.sharedCare}</Text> : undefined}
      />
      <SettingsGroup>
        <CareRow
          icon={
            <span className={ringInk}>
              <Ring
                segments={[{ value: state.fullness }]}
                max={100}
                size={26}
                width={3}
                trackOpacity={0.2}
                label={`${copy.fullnessLabel} ${fullness}`}
              />
            </span>
          }
          label={copy.fullnessLabel}
          value={fullness}
          hint={
            state.fullness >= 100
              ? copy.feedFull
              : state.food < 1
                ? copy.feedEmpty
                : copy.kibbleDesc
          }
        >
          <Button
            data-pet-feed
            variant="secondary"
            size="sm"
            disabled={disabled || !canFeed}
            onClick={onFeed}
          >
            {copy.feedBtn}
          </Button>
        </CareRow>
        <CareRow
          icon={<GlyphIcon d={ICONS.sparkles} size={18} className="text-fg-muted" />}
          label={copy.pantryLabel}
          value={`${state.food} ${state.food === 1 ? copy.portion : copy.pantryUnit}`}
          hint={state.streak > 0 ? copy.streakUnit(state.streak) : copy.checkinTitle}
        >
          {onCheckIn && (
            <Button
              data-pet-checkin
              variant={state.food === 0 && !state.checkedInToday ? "primary" : "secondary"}
              size="sm"
              disabled={disabled || state.checkedInToday}
              onClick={onCheckIn}
            >
              {state.checkedInToday ? copy.checkedInBtn : copy.checkinBtn}
            </Button>
          )}
        </CareRow>
        <CareRow
          icon={<GlyphIcon d={ICONS.coin} size={18} className="text-fg-muted" />}
          label={copy.coinsLabel}
          value={state.coins.toFixed(2)}
          hint={copy.coinsHint}
        >
          {onBuyFood && (
            <Button
              data-pet-buy-food
              variant="secondary"
              size="sm"
              disabled={disabled || !canBuy}
              title={canBuy ? undefined : copy.buyShort}
              onClick={onBuyFood}
            >
              {copy.buyBtn}
            </Button>
          )}
        </CareRow>
      </SettingsGroup>
    </Card>
  );
}

const HEAT_CELL_BG: Readonly<Record<0 | 1 | 2 | 3 | 4, string>> = {
  0: "color-mix(in srgb, var(--ui-fg, #111827) 12%, transparent)",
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
        level={2}
        title={copy.usageTitle}
        description={copy.usageSub(weeksCount)}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-3">
            <div className="flex items-center justify-end gap-1.5">
              <Text variant="caption">{copy.usageLess}</Text>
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
              <Text variant="caption">{copy.usageMore}</Text>
            </div>
            <Pill>{copy.usageTotal(formatTokens(total))}</Pill>
          </div>
        }
      />
      {/* Anchor narrow scrollers to the latest week while keeping the days chronological. */}
      <div className="overflow-x-auto pb-0.5" style={{ direction: "rtl" }}>
        <div
          data-pet-usage-heatmap
          style={{
            direction: "ltr",
            display: "grid",
            gridTemplateColumns: `repeat(${Math.max(1, weeks.length)}, minmax(8px, 1fr))`,
            gap: "3px",
            minWidth: "min-content",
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
                return (
                  <span
                    key={entry?.day ?? di}
                    title={entry ? `${entry.day}: ${formatTokens(entry.tokens)}` : undefined}
                    style={{
                      display: "block",
                      width: "100%",
                      aspectRatio: "1 / 1",
                      maxHeight: 12,
                      borderRadius: "2px",
                      backgroundColor: entry
                        ? HEAT_CELL_BG[heatLevel(entry.tokens, busiest)]
                        : undefined,
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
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
  const [days, setDays] = useState<DayUsage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setFailed(false);
    setDays(null);
    void readDailyUsage(weeks).then(
      (loaded) => {
        if (!cancelled) setDays(loaded);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, weeks, attempt]);
  if (!open) return null;
  if (failed) {
    return (
      <Notice tone="danger" retry={{ label: copy.retry, onClick: () => setAttempt((n) => n + 1) }}>
        {copy.usageError}
      </Notice>
    );
  }
  if (!days) {
    return (
      <Text variant="caption" role="status">
        {copy.loadingUsage}
      </Text>
    );
  }
  return <UsageGraph days={days} copy={copy} weeksCount={weeks} />;
}

export function HabitCard({
  state,
  copy,
  disabled,
  children,
  onEditDefaults,
  onAreaChange,
  onTalkChange,
  onSharedHabitChange,
}: {
  state: PanelState;
  copy: Copy;
  disabled?: boolean;
  children?: ReactNode;
  onEditDefaults?(): void;
  onAreaChange(area: RoamArea | "shared"): void;
  onTalkChange(talk: TalkFreq | "shared"): void;
  onSharedHabitChange(patch: { area?: RoamArea; talk?: TalkFreq }): void;
}) {
  const hasOverride = !state.inheritsArea || !state.inheritsTalk;
  return (
    <Card as="section" padding="md" data-pet-habits>
      <CardHeader
        level={2}
        title={copy.habitTitle}
        actions={
          onEditDefaults && (
            <Button variant="link" size="xs" onClick={onEditDefaults}>
              {copy.editDefaults}
              <GlyphIcon d={ICONS.chevronRight} size={13} />
            </Button>
          )
        }
      />
      <SettingsGroup>
        <PrefRow label={copy.areaLabel}>
          <div style={{ width: 196, maxWidth: "100%" }}>
            <Select
              disabled={disabled}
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
          <div style={{ width: 196, maxWidth: "100%" }}>
            <Select
              disabled={disabled}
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
      </SettingsGroup>
      {hasOverride && (
        <div className="mt-1 flex justify-end">
          <Button
            variant="link"
            size="xs"
            disabled={
              disabled || (state.area === state.sharedArea && state.talk === state.sharedTalk)
            }
            onClick={() => onSharedHabitChange({ area: state.area, talk: state.talk })}
          >
            {copy.applyShared}
          </Button>
        </div>
      )}
      {children && <div className="mt-3">{children}</div>}
    </Card>
  );
}

export function PetMenu({ state, callbacks }: { state: PanelState; callbacks: PetMenuCallbacks }) {
  const at = state.menuAt;
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!at) {
      setPos(null);
      return;
    }
    const update = () => {
      const el = menuRef.current;
      if (!el) return;
      // Leave space to see the pet grow without moving the slider under the pointer.
      const room = window.innerWidth - el.offsetWidth - 8;
      const leftSide = at.x - 144 - el.offsetWidth;
      const rightSide = at.x + 144;
      const beside = leftSide >= 8 || rightSide <= room;
      const x =
        leftSide >= 8 ? leftSide : rightSide <= room ? rightSide : at.x - el.offsetWidth / 2;
      const left = Math.max(8, Math.min(room, x));
      const top = Math.max(
        8,
        Math.min(
          window.innerHeight - el.offsetHeight - 8,
          beside ? at.y : at.y - el.offsetHeight - 8,
        ),
      );
      setPos({ left, top });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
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
      className={`${menuPanelClass} pointer-events-auto fixed z-50`}
      style={{
        position: "fixed",
        pointerEvents: "auto",
        zIndex: 50,
        width: "min(232px, calc(100vw - 16px))",
        maxHeight: "calc(100dvh - 16px)",
        overflowY: "auto",
        left: `${(pos ?? { left: at.x }).left}px`,
        top: `${(pos ?? { top: at.y }).top}px`,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Menu density="sm">
        <MenuItem
          label={copy.menuFeed(state.food)}
          disabled={state.food < 1 || state.fullness >= 100}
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
          label={copy.menuWorkbench}
          onSelect={() => {
            callbacks.onCloseMenu();
            callbacks.onOpenWorkbench();
          }}
        />
      </Menu>
      <div className="mt-1 border-t border-line-muted px-2 py-2">
        <PetSizeControl petId={state.petId} language={state.language} />
      </div>
    </div>
  );
}

export { COPY as PET_COPY };
