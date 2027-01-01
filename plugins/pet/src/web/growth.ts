/** Lifetime XP is shared by all pets. Only the check-in contribution needs storage. */
export interface Growth {
  level: number;
  total: number;
  /** XP earned within the current level, from 0 to 99. */
  progress: number;
  tokenXp: number;
  checkinXp: number;
}

function whole(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export const TOKENS_PER_XP = 10_000;

export function petGrowth(mined: number, checkinXp: number): Growth {
  const tokenXp = Math.floor(whole(mined) / TOKENS_PER_XP);
  const earned = whole(checkinXp);
  const total = tokenXp + earned;
  return {
    level: 1 + Math.floor(total / 100),
    total,
    progress: total % 100,
    tokenXp,
    checkinXp: earned,
  };
}

/** The reward for the day that brings the streak to this length. */
export function checkinReward(streak: number): number {
  return streak > 0 && streak % 7 === 0 ? 40 : 10;
}

/** Reject invalid calendar dates, including dates that JavaScript would roll into next month. */
export function isCheckinDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function checkinStatus(
  checkin: { last?: string; streak?: number } | undefined,
  today: string,
): { checkedInToday: boolean; streak: number } {
  const last = checkin?.last;
  if (!isCheckinDay(today) || !isCheckinDay(last)) {
    return { checkedInToday: false, streak: 0 };
  }
  const streak = whole(checkin?.streak ?? 0);
  if (last === today) return { checkedInToday: true, streak: Math.max(1, streak) };

  // Date-only ISO strings parse at UTC midnight, so DST and the host time zone
  // cannot change the distance between the caller's local calendar dates.
  const consecutive = Date.parse(today) - Date.parse(last) === 86_400_000;
  return { checkedInToday: false, streak: consecutive ? streak : 0 };
}
