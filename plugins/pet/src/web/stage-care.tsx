import { Button, GlyphIcon, ICONS, Pill, Ring } from "@prismshadow/penguin-ui";
import { checkinReward } from "./growth.js";
import { FULLNESS_PER_FEED } from "./multi-pet.js";
import { PET_COPY } from "./panel.js";
import type { PanelState } from "./types.js";

export type CareAction = "feed" | "checkin";
export type PendingCare = { action: CareAction; petId: string } | null;

const labels = {
  en: {
    level: (n: number) => `Lv. ${n}`,
    growth: "Level progress",
    breakdown: (g: PanelState["growth"]) =>
      `${g.total} XP total · ${g.tokenXp} from tokens · ${g.checkinXp} from check-ins`,
    reward: (xp: number) => `Check in +${xp} XP · +1 meal`,
    feed: (amount: number) => `Feed +${amount}`,
  },
  zh: {
    level: (n: number) => `${n} 级`,
    growth: "升级进度",
    breakdown: (g: PanelState["growth"]) =>
      `共 ${g.total} 点 · Token ${g.tokenXp} 点 · 签到 ${g.checkinXp} 点`,
    reward: (xp: number) => `签到 +1 份口粮 · +${xp} 点`,
    feed: (amount: number) => `喂食 +${amount}`,
  },
};

/** Only mounted inside the open composer. Keep the input reachable above a mobile keyboard. */
export function StageCare({
  state,
  pending,
  onFeed,
  onCheckIn,
}: {
  state: PanelState;
  pending: PendingCare;
  onFeed(): void;
  onCheckIn(): void;
}) {
  const { name, growth, fullness, food, streak, checkedInToday, language } = state;
  const copy = PET_COPY[language];
  const text = labels[language];
  const feedLimit = fullness >= 100 ? copy.feedFull : food < 1 ? copy.feedEmpty : null;

  return (
    <div
      data-pet-quick-care
      className="min-h-0 overflow-y-auto border-b border-line-muted px-1 pb-2 text-xs text-fg"
      style={{ fontVariantNumeric: "tabular-nums", overscrollBehavior: "contain" }}
    >
      <div className="flex items-center gap-2" title={text.breakdown(growth)}>
        <span className="min-w-0 truncate text-sm font-semibold" title={name}>
          {name}
        </span>
        <Pill>{text.level(growth.level)}</Pill>
        <span className="ml-auto shrink-0 text-fg-muted">
          {growth.progress} / 100 {language === "zh" ? "点" : "XP"}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={text.growth}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={growth.progress}
        className="mt-1.5 overflow-hidden rounded-full"
        style={{ height: 5, background: "color-mix(in srgb, var(--ui-fg) 12%, transparent)" }}
      >
        <div
          className="rounded-full"
          style={{
            height: "100%",
            width: `${growth.progress}%`,
            background: "linear-gradient(90deg, #18a69a, #4ab7cc)",
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 py-2 text-fg-muted">
        <span className="flex items-center gap-1">
          <span
            aria-hidden="true"
            className={fullness <= 20 ? "text-tone-danger-fg" : "text-accent"}
          >
            <Ring
              segments={[{ value: fullness }]}
              size={14}
              width={2}
              max={100}
              label={copy.fullnessLabel}
            />
          </span>
          {copy.fullnessLabel} <strong className="text-fg">{fullness}%</strong>
        </span>
        <span>
          {copy.pantryLabel} <strong className="text-fg">{food}</strong>
        </span>
        <span className="flex items-center gap-1">
          <GlyphIcon d={ICONS.sparkles} size={14} />
          {copy.streakUnit(streak)}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          data-pet-quick-checkin
          type="button"
          size="sm"
          className="grow"
          variant={food === 0 && !checkedInToday ? "primary" : "secondary"}
          disabled={!!pending || checkedInToday}
          loading={pending?.action === "checkin"}
          onClick={onCheckIn}
        >
          {checkedInToday ? copy.checkedInBtn : text.reward(checkinReward(streak + 1))}
        </Button>
        <Button
          className="grow"
          data-pet-quick-feed
          type="button"
          size="sm"
          variant="secondary"
          title={feedLimit ?? copy.kibbleDesc}
          disabled={!!pending || !!feedLimit}
          loading={pending?.action === "feed" && pending.petId === state.petId}
          onClick={onFeed}
        >
          {feedLimit ?? text.feed(Math.min(FULLNESS_PER_FEED, 100 - fullness))}
        </Button>
      </div>
    </div>
  );
}
