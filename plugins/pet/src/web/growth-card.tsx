import { useState, useEffect } from "react";
import { Button, Card, GlyphIcon, ICONS } from "@prismshadow/penguin-ui";
import { FULLNESS_PER_FEED } from "./multi-pet.js";
import { checkinReward } from "./growth.js";
import type { PET_COPY } from "./panel.js";
import type { PanelState, PetLanguage } from "./types.js";

const labels = {
  zh: {
    level: (n: number) => `等级 ${n}`,
    growth: "成长值",
    levelUp: (n: number) => `已升至 ${n} 级！`,
    unit: "点",
    rules: "成长明细",
    collapse: "收起",
    feed: (n: number) => `喂食 +${n}`,
    next: (n: number) => `距升级还差 ${n} 点`,
    total: (n: string) => `累计 ${n} 点`,
    sources: "所有宠物共享成长值，每 100 点升一级。断签后保留已获得的成长值。",
    tokens: "所有可访问项目每 1 万 Token 得 1 点",
    daily: "每天签到得 10 点和 1 份口粮",
    bonus: "每连续 7 天额外得 30 点",
    week: "第 7 天额外 +30 点",
    sign: "签到",
    reward: (n: number) => `+${n} 点 · +1 份口粮`,
    wallet: "共享库存",
    shop: "1 币换 2 份",
    food: (n: number) => `${n} 份口粮`,
    coins: (n: string) => `${n} 币`,
    foodTip: "喂食消耗 1 份口粮，饱食度最多增加 20。",
    shopTip: "每累计 100 万 Token 得 1 币，可兑换 2 份口粮。",
  },
  en: {
    level: (n: number) => `Level ${n}`,
    growth: "Growth",
    levelUp: (n: number) => `Reached level ${n}!`,
    unit: "XP",
    rules: "XP details",
    collapse: "Less",
    feed: (n: number) => `Feed +${n}`,
    next: (n: number) => `${n} XP to level up`,
    total: (n: string) => `${n} XP earned`,
    sources:
      "All pets share growth. Every 100 XP earns a level. Missing a day resets only the streak.",
    tokens: "1 XP per 10,000 tokens across accessible projects",
    daily: "10 XP and 1 portion per check-in",
    bonus: "30 bonus XP every 7 days in a row",
    week: "Day 7 +30 XP",
    sign: "Check in",
    reward: (n: number) => `+${n} XP · +1 portion`,
    wallet: "Shared supplies",
    shop: "Buy 2 (1 coin)",
    food: (n: number) => (n === 1 ? "1 portion" : `${n} portions`),
    coins: (n: string) => `${n} coins`,
    foodTip: "Feeding uses 1 portion and adds up to 20 fullness.",
    shopTip: "Every million tokens earns 1 coin. Each coin buys 2 portions.",
  },
};

const styles = `
  [data-pet-care] { font-size:.8125rem; line-height:1.4; font-variant-numeric:tabular-nums; }
  [data-pet-care] [data-stats] {display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr);}
  [data-pet-care] [data-stat] {display:grid;align-content:space-between;gap:9px; padding:16px 20px;min-width:0;}
  [data-pet-care] [data-stat]:nth-child(even){border-inline-start:1px solid var(--ui-line-muted);}
  [data-pet-care] [data-stat=growth] {background:linear-gradient(118deg,color-mix(in srgb,#21b599 11%,transparent),transparent);}
  [data-pet-care] [data-line] {display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;gap:4px 8px;min-width:0;}
  [data-pet-care] [data-level] {display:flex;align-items:center;gap:7px;font-weight:600;font-size:1.125rem;line-height:1.4;}
  [data-pet-care] [data-streak] {font-size:.9375rem;font-weight:600;}
  [data-pet-care] [data-muted] {color:var(--ui-fg-muted);font-size:.75rem;}
  [data-pet-care] [data-meter] {height:7px; border-radius:8px; overflow:hidden; background:color-mix(in srgb,currentColor 9%,transparent);}
  [data-pet-care] [data-meter] > div {height:100%;border-radius:inherit;background:linear-gradient(90deg,#118d87,#28be97);}
  [data-pet-care] [data-meter=food] > div {background:#e5a038;}
  [data-pet-care] [data-days] {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;}
  [data-pet-care] [data-day] {display:grid;place-items:center;border-radius:7px;height:25px;font-weight:500;background:var(--ui-surface-muted);font-size:.75rem;color:var(--ui-fg-muted);}
  [data-pet-care] [data-day=done] {background:#127e70;color:white;}
  [data-pet-care] [data-day=today] {box-shadow:inset 0 0 0 1.5px #19a48e;color:var(--ui-fg);background:color-mix(in srgb,#21b599 13%,transparent);}
  [data-pet-care] [data-day=bonus] {background:var(--ui-tone-attention-bg);color:var(--ui-tone-attention-fg);}
  [data-pet-care] [data-row] {border-top:1px solid var(--ui-line-muted);}
  [data-pet-care] [data-row] [data-stat] {padding-block:13px;display:flex;align-items:center;justify-content:space-between;gap:10px;}
  [data-pet-care] [data-wallet],[data-pet-care] [data-fullness] {display:grid;gap:4px;min-width:0;flex:1;}
  [data-pet-care] [data-wallet] {gap:2px;}
  [data-pet-care] [data-line=coins] {justify-content:start;gap:5px;}
  [data-pet-care] [data-breakdown] {display:grid;gap:7px;padding:14px 20px;border-top:1px solid var(--ui-line-muted);}
  @media (prefers-reduced-motion:no-preference) {
    [data-pet-care] [data-meter] > div {transition:width 240ms ease-out;}
  }
  @container pet-overview (width < 610px) {
    [data-pet-care] [data-stat] {padding:11px 13px;gap:6px;}
    [data-pet-care] [data-row] [data-stat] {padding-block:10px;gap:8px;}
    [data-pet-care] [data-line] {gap:3px 4px;}
    [data-pet-care] [data-days] {gap:3px;}
    [data-pet-care] [data-day] {height:21px;border-radius:6px;}
    [data-pet-care] [data-level] {font-size:1rem;}
  }
  @container pet-overview (width < 445px) {
    [data-pet-care] [data-stats] {grid-template-columns:minmax(0,1fr);}
    [data-pet-care] [data-stat]:nth-child(even){border-inline-start:0;border-top:1px solid var(--ui-line-muted);}
  }
`;

export type CareAction = "feed" | "checkin" | "buy";

function Meter({ label, value, food = false }: { label: string; value: number; food?: boolean }) {
  return (
    <div
      data-meter={food ? "food" : "growth"}
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: value + "%" }} />
    </div>
  );
}

export function StatusCard({
  state,
  copy,
  disabled,
  pending,
  onFeed,
  onCheckIn,
  onBuyFood,
}: {
  state: PanelState;
  copy: (typeof PET_COPY)[PetLanguage];
  disabled?: boolean;
  pending?: CareAction;
  onFeed(): void;
  onCheckIn?(): void;
  onBuyFood?(): void;
}) {
  const [expanded, setExpanded] = useState(false);
  const text = labels[state.language];
  const { growth, streak, checkedInToday, food, coins, fullness } = state;
  const [previousLevel, setPreviousLevel] = useState(growth.level);
  useEffect(() => {
    if (growth.level === previousLevel) return;
    const timer = window.setTimeout(() => setPreviousLevel(growth.level), 3500);
    return () => window.clearTimeout(timer);
  }, [growth.level, previousLevel]);
  const pretty = (n: number) => n.toLocaleString(state.language);
  const claimed = checkedInToday ? ((streak - 1) % 7) + 1 : streak % 7;
  const reward = checkinReward(checkedInToday ? streak : streak + 1);
  const canFeed = food > 0 && fullness < 100;
  return (
    <Card padding="none" style={{ overflow: "hidden" }} data-pet-care>
      <style>{styles}</style>
      <div data-stats>
        <section data-stat="growth" aria-label={text.growth}>
          <div data-line>
            <span data-level data-pet-level>
              <GlyphIcon d={ICONS.sparkles} size={19} />
              {text.level(growth.level)}
            </span>
            <Button
              variant="link"
              size="xs"
              data-pet-xp-details
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? text.collapse : text.rules}
            </Button>
          </div>
          <div className="grid gap-1">
            <div data-line>
              <span>{text.growth}</span>
              <strong>{growth.progress} / 100</strong>
            </div>
            <Meter label={text.growth} value={growth.progress} />
          </div>
          <div data-line data-muted>
            <span>{text.total(pretty(growth.total))}</span>
            <span role="status">
              {growth.level > previousLevel ? (
                <strong className="text-tone-success-fg">{text.levelUp(growth.level)}</strong>
              ) : (
                text.next(100 - growth.progress)
              )}
            </span>
          </div>
        </section>
        <section data-stat="streak" aria-label={copy.checkinTitle}>
          <div data-line>
            <span data-streak>{copy.streakUnit(streak)}</span>
            <span data-muted>{text.week}</span>
          </div>
          <div data-days aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <span
                key={i}
                data-day={
                  i < claimed
                    ? "done"
                    : i === claimed && !checkedInToday
                      ? "today"
                      : i === 6
                        ? "bonus"
                        : "future"
                }
              >
                {i < claimed ? (
                  <GlyphIcon d={ICONS.check} size={14} />
                ) : i === 6 ? (
                  <GlyphIcon d={ICONS.sparkles} size={14} />
                ) : (
                  i + 1
                )}
              </span>
            ))}
          </div>
          <div data-line>
            <span data-muted>{text.reward(reward)}</span>
            {onCheckIn && (
              <Button
                data-pet-checkin
                size="sm"
                variant={checkedInToday ? "secondary" : "primary"}
                disabled={disabled || checkedInToday}
                loading={pending === "checkin"}
                onClick={onCheckIn}
              >
                {checkedInToday ? copy.checkedInBtn : text.sign}
              </Button>
            )}
          </div>
        </section>
      </div>
      {expanded && (
        <div data-breakdown>
          <div data-line>
            <strong>{text.tokens}</strong>
            <span>
              {pretty(growth.tokenXp)} {text.unit}
            </span>
          </div>
          <div data-line>
            <strong>{text.daily}</strong>
            <span>
              {pretty(growth.checkinXp)} {text.unit}
            </span>
          </div>
          <span data-muted>
            {text.bonus} · {text.sources}
          </span>
          <span data-muted>
            {text.foodTip} {text.shopTip}
          </span>
        </div>
      )}
      <div data-stats data-row>
        <div data-stat>
          <div data-fullness>
            <div data-line>
              <span>{copy.fullnessLabel}</span>
              <strong>{fullness}%</strong>
            </div>
            <Meter food label={copy.fullnessLabel} value={fullness} />
          </div>
          <Button
            variant="secondary"
            size="sm"
            data-pet-feed
            disabled={disabled || !canFeed}
            title={text.foodTip}
            loading={pending === "feed"}
            onClick={onFeed}
          >
            {fullness >= 100
              ? copy.feedFull
              : food < 1
                ? copy.feedEmpty
                : text.feed(Math.min(FULLNESS_PER_FEED, 100 - fullness))}
          </Button>
        </div>
        <div data-stat>
          <div data-wallet aria-label={text.wallet}>
            <span>{text.food(food)}</span>
            <span data-muted data-line="coins">
              <GlyphIcon d={ICONS.coin} size={14} />
              {text.coins(coins.toFixed(2))}
            </span>
          </div>
          {onBuyFood && (
            <Button
              data-pet-buy-food
              variant="secondary"
              size="sm"
              title={text.shopTip}
              disabled={disabled || coins < 1}
              loading={pending === "buy"}
              onClick={onBuyFood}
            >
              {text.shop}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
