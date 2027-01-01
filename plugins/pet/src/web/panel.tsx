/** Desktop preferences, token usage and the stage context menu. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Button,
  Card,
  GlyphIcon,
  ICONS,
  Menu,
  MenuItem,
  MenuSeparator,
  Notice,
  Pill,
  Select,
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
    streakUnit: (n: number) => (n === 0 ? "每日签到" : `连续 ${n} 天`),
    usageTitle: "Token 用量",
    usageSub: (weeks: number) => `近 ${weeks} 周`,
    usageTotal: (tokens: string) => `共 ${tokens}`,
    usageScope: "所有项目",
    usageWeekdays: ["周一", "周三", "周五", "周日"],
    usageLess: "少",
    usageMore: "多",
    habitTitle: "移动与互动",
    editDefaults: "共享默认值",
    usageError: "无法加载 Token 用量。",
    retry: "重试",
    loadingUsage: "正在加载 Token 用量…",
    visibleLabel: "显示在桌面上",
    followShared: (val: string) => `跟随共享（${val}）`,
    applyShared: "设为共享默认值",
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
    menuLevel: (level: number) => `等级 ${level}`,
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
    streakUnit: (n: number) => (n === 0 ? "Daily check-in" : `${n}-day streak`),
    usageTitle: "Token usage",
    usageSub: (weeks: number) => `Last ${weeks} weeks`,
    usageTotal: (tokens: string) => `${tokens} total`,
    usageScope: "All projects",
    usageWeekdays: ["Mon", "Wed", "Fri", "Sun"],
    usageLess: "Less",
    usageMore: "More",
    habitTitle: "Movement & chat",
    editDefaults: "Shared defaults",
    usageError: "Couldn’t load token usage.",
    retry: "Retry",
    loadingUsage: "Loading token usage…",
    visibleLabel: "Show on desktop",
    followShared: (val: string) => `Shared (${val})`,
    applyShared: "Use as shared defaults",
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
    menuLevel: (level: number) => `Level ${level}`,
    menuChat: "Chat…",
    menuRest: "Rest",
    menuWake: "Wake",
    menuWorkbench: "Open workbench…",
  },
} as const;

type Copy = (typeof COPY)[PetLanguage];

const AREA_KEYS: readonly RoamArea[] = ["page", "lower", "dock", "spot"];
const TALK_KEYS: readonly TalkFreq[] = ["off", "rare", "normal", "chatty"];

/* ---------- usage ---------- */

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
  days: readonly DayUsage[] | null;
  copy: Copy;
  weeksCount?: number;
}) {
  const busiest = days?.reduce((max, day) => Math.max(max, day.tokens), 0) ?? 0;
  const total = days?.reduce((sum, day) => sum + day.tokens, 0) ?? 0;
  const columns = days ? Math.ceil(days.length / 7) : weeksCount;
  const rowStyle = {
    display: "grid",
    gridTemplateRows: "repeat(7, clamp(8px, 1.65cqi, 13px))",
    rowGap: 3,
  };

  return (
    <Card
      as="section"
      padding="md"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 style={{ fontSize: "1rem", fontWeight: 500, margin: 0 }}>{copy.usageTitle}</h2>
          <Text variant="caption">
            {copy.usageScope} · {copy.usageSub(weeksCount)}
          </Text>
        </div>
        <span role="status">
          {days ? (
            <Pill>{copy.usageTotal(formatTokens(total))}</Pill>
          ) : (
            <Text variant="caption">{copy.loadingUsage}</Text>
          )}
        </span>
      </div>
      <div
        style={{
          containerType: "inline-size",
          display: "grid",
          gridTemplateColumns: "auto minmax(0, 1fr)",
          gap: 10,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            ...rowStyle,
            alignItems: "center",
            textAlign: "end",
            fontSize: ".6875rem",
            color: "var(--ui-fg-muted)",
          }}
        >
          {copy.usageWeekdays.map((label, index) => (
            <span key={label} style={{ gridRow: 2 * index + 1 }}>
              {label}
            </span>
          ))}
        </div>
        {/* Keep the newest week visible on narrow screens and reserve the chart while loading. */}
        <div style={{ overflowX: "auto", direction: "rtl" }} aria-busy={!days}>
          <div
            data-pet-usage-heatmap={days ? "" : undefined}
            aria-hidden={!days}
            style={{
              direction: "ltr",
              display: "grid",
              gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(5px, 1fr))`,
              columnGap: "clamp(2px, .4cqi, 3px)",
              minWidth: "min-content",
              opacity: days ? 1 : 0.5,
            }}
          >
            {Array.from({ length: columns }, (_, week) => (
              <div key={week} style={rowStyle}>
                {Array.from({ length: 7 }, (_, row) => {
                  const entry = days?.[week * 7 + row];
                  if (days && !entry) return null;
                  return (
                    <span
                      key={row}
                      title={entry ? `${entry.day}: ${formatTokens(entry.tokens)}` : undefined}
                      style={{
                        borderRadius: 2,
                        backgroundColor: HEAT_CELL_BG[entry ? heatLevel(entry.tokens, busiest) : 0],
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Text variant="caption" style={{ fontVariantNumeric: "tabular-nums" }}>
          {days?.length ? `${days[0]!.day} – ${days[days.length - 1]!.day}` : null}
        </Text>
        <div className="flex items-center gap-1.5">
          <Text variant="caption">{copy.usageLess}</Text>
          {([0, 1, 2, 3, 4] as const).map((level) => (
            <span
              key={level}
              style={{
                width: 10,
                height: 10,
                borderRadius: 2,
                backgroundColor: HEAT_CELL_BG[level],
              }}
            />
          ))}
          <Text variant="caption">{copy.usageMore}</Text>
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
  return <UsageGraph days={days} copy={copy} weeksCount={weeks} />;
}

/* ---------- desktop preferences ---------- */

const habitStyles = `
  [data-pet-preferences] {
    display: grid;
    grid-template-columns: 1fr .9fr 1.1fr;
    align-items: end;
    gap: 8px 16px;
  }
  [data-pet-preferences] > * { min-width: 0; }
  @container pet-habits (width < 600px) {
    [data-pet-preferences] { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 12px; }
    [data-pet-preferences] > [data-pet-size] { grid-column: 1 / -1; }
  }
  @container pet-habits (width < 380px) {
    [data-pet-preferences] { grid-template-columns: minmax(0, 1fr); }
  }
`;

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
  const canShare = state.area !== state.sharedArea || state.talk !== state.sharedTalk;
  return (
    <Card
      as="section"
      padding="md"
      data-pet-habits
      style={{
        container: "pet-habits / inline-size",
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr)",
        gridColumn: "1 / -1",
        gap: 8,
        padding: "12px 16px",
        minWidth: 0,
      }}
    >
      <style>{habitStyles}</style>
      <div className="flex flex-wrap items-center justify-between gap-1" style={{ minHeight: 24 }}>
        <h2 style={{ fontSize: "1rem", fontWeight: 500, margin: 0 }}>{copy.habitTitle}</h2>
        {canShare ? (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            disabled={disabled}
            onClick={() => onSharedHabitChange({ area: state.area, talk: state.talk })}
          >
            {copy.applyShared}
          </Button>
        ) : (
          onEditDefaults && (
            <Button type="button" variant="link" size="xs" onClick={onEditDefaults}>
              {copy.editDefaults}
              <GlyphIcon d={ICONS.chevronRight} size={13} />
            </Button>
          )
        )}
      </div>
      <div data-pet-preferences>
        <Select
          disabled={disabled}
          value={state.inheritsArea ? "shared" : state.area}
          onChange={(e) => onAreaChange(e.target.value as RoamArea | "shared")}
          label={copy.areaLabel}
          size="sm"
        >
          <option value="shared">{copy.followShared(copy.areas[state.sharedArea])}</option>
          {AREA_KEYS.map((value) => (
            <option key={value} value={value}>
              {copy.areas[value]}
            </option>
          ))}
        </Select>
        <Select
          disabled={disabled}
          value={state.inheritsTalk ? "shared" : state.talk}
          onChange={(e) => onTalkChange(e.target.value as TalkFreq | "shared")}
          label={copy.talkLabel}
          size="sm"
        >
          <option value="shared">{copy.followShared(copy.talks[state.sharedTalk])}</option>
          {TALK_KEYS.map((value) => (
            <option key={value} value={value}>
              {copy.talks[value]}
            </option>
          ))}
        </Select>
        {children ?? <PetSizeControl petId={state.petId} language={state.language} />}
      </div>
    </Card>
  );
}

/* ---------- stage context menu ---------- */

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
        overscrollBehavior: "contain",
        left: pos?.left ?? at.x,
        top: pos?.top ?? at.y,
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="mb-1 border-b border-line-muted px-2 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-medium" title={state.name}>
            {state.name}
          </span>
          <Pill>{copy.menuLevel(state.growth.level)}</Pill>
        </div>
        <div className="mt-1 flex items-center gap-2">
          <Text variant="caption">{copy.fullnessLabel}</Text>
          <span
            aria-hidden="true"
            style={{
              flex: 1,
              height: 4,
              borderRadius: 4,
              backgroundColor: "var(--ui-line)",
              overflow: "hidden",
            }}
          >
            <span
              style={{
                display: "block",
                width: `${state.fullness}%`,
                height: "100%",
                borderRadius: 4,
                backgroundColor:
                  state.fullness <= 20 ? "var(--ui-tone-danger-fg)" : "var(--ui-accent)",
              }}
            />
          </span>
          <Text variant="caption" style={{ fontVariantNumeric: "tabular-nums" }}>
            {state.fullness}%
          </Text>
        </div>
      </div>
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
