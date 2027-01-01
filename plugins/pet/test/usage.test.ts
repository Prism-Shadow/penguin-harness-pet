/**
 * - Concurrent views of one date range share a read, while other ranges and retries stay fresh.
 * - A failed project lookup must not prevent a later retry.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  dayWindow,
  formatTokens,
  heatLevel,
  localDay,
  readDailyUsage,
  readTotalTokens,
  weekStart,
} from "../src/web/usage.js";

describe("usage helpers", () => {
  it("formats token counts cleanly", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(812)).toBe("812");
    expect(formatTokens(34_200)).toBe("34k");
    expect(formatTokens(1_250_000)).toBe("1.3M");
    expect(formatTokens(12_400_000)).toBe("12M");
  });

  it("computes relative heat levels in quarters of the busiest day", () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(10, 0)).toBe(0);
    expect(heatLevel(25, 100)).toBe(1);
    expect(heatLevel(50, 100)).toBe(2);
    expect(heatLevel(75, 100)).toBe(3);
    expect(heatLevel(76, 100)).toBe(4);
  });

  it("aligns the day window to the Monday weeks-1 weeks before today", () => {
    const wed = new Date(2026, 10, 18, 12, 0, 0); // Wed Nov 18, 2026
    const mon = weekStart(wed);
    expect(localDay(mon)).toBe("2026-11-16");
    const win = dayWindow(2, wed);
    expect(win[0]?.day).toBe(localDay(addDays(mon, -7)));
    expect(win.at(-1)?.day).toBe("2026-11-18");
    expect(win.every((d) => d.tokens === 0)).toBe(true);
  });
});

describe("daily usage requests", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shares only overlapping reads of the same date range", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 18, 12));
    const fetch = vi.fn(async (url: string) =>
      url === "/api/projects"
        ? Response.json({ projects: [{ projectId: "demo" }] })
        : Response.json({ series: [{ bucket: "2026-11-18", total: 42 }] }),
    );
    vi.stubGlobal("fetch", fetch);
    const [first, second, longer] = await Promise.all([
      readDailyUsage(1),
      readDailyUsage(1),
      readDailyUsage(2),
    ]);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(first.at(-1)?.tokens).toBe(42);
    expect(second).toEqual(first);
    expect(longer.length).toBe(first.length + 7);
    await readDailyUsage(1);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("retries a failed project lookup", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValueOnce(Response.json({ projects: [] })),
    );
    await expect(readDailyUsage(1)).rejects.toThrow("503");
    await expect(readDailyUsage(1)).resolves.toEqual(expect.any(Array));
  });
});

describe("lifetime token growth", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("sums all models once per project without querying the chart", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url === "/api/projects")
        return Response.json({
          projects: [{ projectId: "a" }, { projectId: "a" }, { projectId: "b" }],
        });
      if (url === "/api/projects/a/usage/model-totals")
        return Response.json({ totals: [{ tokens: 5000 }, { tokens: 8000 }] });
      if (url === "/api/projects/b/usage/model-totals")
        return Response.json({ totals: [{ tokens: 9000 }] });
      throw new Error("Unexpected request");
    });
    vi.stubGlobal("fetch", fetch);
    expect(await readTotalTokens()).toBe(22000);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("does not award a partial sync after errors or malformed counters", async () => {
    for (const response of [
      new Response(null, { status: 503 }),
      Response.json({ totals: [{ tokens: -1 }] }),
      Response.json({}),
    ]) {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValueOnce(
            Response.json({ projects: [{ projectId: "a" }, { projectId: "b" }] }),
          )
          .mockResolvedValueOnce(Response.json({ totals: [{ tokens: 10000 }] }))
          .mockResolvedValueOnce(response),
      );
      expect(await readTotalTokens()).toBeNull();
    }
  });
});
