/**
 * The dialog's Token reading: how many Tokens this install used on each day of the last few
 * weeks, as the daily contribution graph draws them.
 */

const API = "/api/projects";

/** One day's total, over every Project. */
export interface DayUsage {
  /** `yyyy-mm-dd`, the reader's own calendar day. */
  day: string;
  tokens: number;
}

interface SeriesPoint {
  bucket?: unknown;
  total?: unknown;
}

/** The local calendar day of an instant, `yyyy-mm-dd`. */
export function localDay(at: Date): string {
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** The same instant `days` days later, at the same time of day. */
export function addDays(at: Date, days: number): Date {
  const next = new Date(at);
  next.setDate(next.getDate() + days);
  return next;
}

/** The Monday of the week `at` falls in, at its first instant. */
export function weekStart(at: Date): Date {
  const start = new Date(at);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** `1.2M` / `34k` / `812`: a Token count as a reader reads it at a glance. */
export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${millions >= 10 ? Math.round(millions) : millions.toFixed(1)}M`;
  }
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}k`;
  return String(Math.round(tokens));
}

async function projectIds(signal: AbortSignal): Promise<string[]> {
  const res = await fetch(API, { credentials: "same-origin", signal });
  if (!res.ok) throw new Error(`/api/projects answered ${res.status}`);
  const body = (await res.json()) as { projects?: Array<{ projectId?: unknown }> };
  return (body.projects ?? [])
    .map((project) => project.projectId)
    .filter((id): id is string => typeof id === "string");
}

/**
 * The window the graph draws, before anything is read: the same `weeks` weeks, oldest first,
 * every day at zero.
 */
export function dayWindow(weeks: number, today: Date = new Date()): DayUsage[] {
  const days: DayUsage[] = [];
  for (let at = windowStart(weeks, today); at <= today; at = addDays(at, 1)) {
    days.push({ day: localDay(at), tokens: 0 });
  }
  return days;
}

function windowStart(weeks: number, today: Date): Date {
  return addDays(weekStart(today), -(weeks - 1) * 7);
}

const pendingUsage = new Map<string, Promise<DayUsage[]>>();

/** The last `weeks` weeks of daily totals, oldest first, zero-filled. */
export function readDailyUsage(weeks: number): Promise<DayUsage[]> {
  const today = new Date();
  const query = new URLSearchParams({
    groupBy: "date",
    granularity: "day",
    from: localDay(windowStart(weeks, today)),
    to: localDay(today),
  }).toString();
  const pending = pendingUsage.get(query);
  if (pending) return pending;
  const request = loadDailyUsage(dayWindow(weeks, today), query).finally(() => {
    pendingUsage.delete(query);
  });
  pendingUsage.set(query, request);
  return request;
}

async function loadDailyUsage(days: DayUsage[], query: string): Promise<DayUsage[]> {
  const totals = new Map<string, number>();
  const signal = AbortSignal.timeout(20000);
  for (const id of await projectIds(signal)) {
    const res = await fetch(`${API}/${encodeURIComponent(id)}/usage?${query}`, {
      credentials: "same-origin",
      signal,
    });
    if (!res.ok) throw new Error("Usage request failed");
    const body = (await res.json()) as { series?: SeriesPoint[] };
    for (const point of body.series ?? []) {
      if (typeof point.bucket !== "string" || typeof point.total !== "number") continue;
      totals.set(point.bucket, (totals.get(point.bucket) ?? 0) + point.total);
    }
  }
  return days.map(({ day }) => ({ day, tokens: totals.get(day) ?? 0 }));
}

export function heatLevel(tokens: number, busiest: number): 0 | 1 | 2 | 3 | 4 {
  if (tokens <= 0) return 0;
  if (busiest <= 0) return 0;
  const share = tokens / busiest;
  if (share <= 0.25) return 1;
  if (share <= 0.5) return 2;
  if (share <= 0.75) return 3;
  return 4;
}

/** The project list contains IDs only. Lifetime totals are independent of the chart range. */
export async function readTotalTokens(): Promise<number | null> {
  try {
    const signal = AbortSignal.timeout(15000);
    const ids = Array.from(new Set(await projectIds(signal)));
    let total = 0;
    // Keep this background request bounded regardless of the number of projects or pets.
    for (let i = 0; i < ids.length; i += 4) {
      const counts = await Promise.all(
        ids.slice(i, i + 4).map(async (id) => {
          const res = await fetch(`${API}/${encodeURIComponent(id)}/usage/model-totals`, {
            credentials: "same-origin",
            signal,
          });
          if (!res.ok) throw new Error("Usage totals unavailable");
          const data = (await res.json()) as { totals?: { tokens: number }[] };
          if (!Array.isArray(data.totals)) throw new Error("Missing usage totals");
          return data.totals.reduce((sum, row) => {
            if (!Number.isSafeInteger(row.tokens) || row.tokens < 0)
              throw new Error("Invalid token count");
            return sum + row.tokens;
          }, 0);
        }),
      );
      total += counts.reduce((sum, count) => sum + count, 0);
    }
    return Number.isSafeInteger(total) ? total : null;
  } catch {
    // A partial count cannot advance the shared balance. Retry at the next scheduled read.
    return null;
  }
}
