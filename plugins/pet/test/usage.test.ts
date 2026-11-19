import { describe, expect, it } from "vitest";
import {
  addDays,
  dayWindow,
  formatTokens,
  heatLevel,
  localDay,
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
