/**
 * Single-instance headful Electron E2E smoke suite for `@penguinharness/pet` + both Live2D
 * figure drivers (`coopanion` and `cubism`).
 *
 * Verifies the real runtime paths that unit tests cannot cover:
 *   1. Installing & activating all three plugins in the desktop shell + Cubism vendor route.
 *   2. First-time onboarding on `/pet` (Coopanion WebGL figure render) + `/pet/embed` bare route.
 *   3. Multi-pet creation, Settings identity rename, feeding, and cross-reload persistence.
 *   4. Danger Zone scoped single-pet deletion (no ghost resurrection) and full empty-state reset.
 */
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HARNESS_ROOT =
  process.env.PENGUIN_HARNESS || path.resolve(REPO_ROOT, "..", "penguin-harness");
const DRIVER_PATH = path.join(
  HARNESS_ROOT,
  "plugins",
  "penguin-testing-electron",
  "dist",
  "driver.mjs",
);
const DESKTOP_MAIN = path.join(HARNESS_ROOT, "packages", "desktop", "dist", "main.js");

const hasDisplay =
  process.platform === "linux"
    ? (process.env.DISPLAY ?? process.env.WAYLAND_DISPLAY) !== undefined
    : !process.env.CI || process.env.PENGUIN_E2E_ELECTRON === "1";

const available = hasDisplay && existsSync(DRIVER_PATH) && existsSync(DESKTOP_MAIN);

interface ElectronDriver {
  launchHarness(opts: {
    root: string;
    dataDir: string;
    lang?: "en" | "zh";
    timeoutMs?: number;
  }): Promise<{
    base: string;
    authHeaders: Record<string, string>;
    window: {
      url(): string;
      goto(url: string, opts?: { waitUntil?: string }): Promise<unknown>;
      reload(opts?: { waitUntil?: string }): Promise<unknown>;
      waitForLoadState(state: string): Promise<void>;
      waitForTimeout(ms: number): Promise<void>;
      on(event: "pageerror", cb: (err: Error) => void): void;
      locator(selector: string): {
        first(): any;
        nth(i: number): any;
        count(): Promise<number>;
        click(opts?: { timeout?: number }): Promise<void>;
        fill(value: string): Promise<void>;
        waitFor(opts: {
          state: "visible" | "hidden" | "attached" | "detached";
          timeout?: number;
        }): Promise<void>;
        evaluate<R>(fn: (el: any) => R): Promise<R>;
        textContent(): Promise<string | null>;
        locator(sel: string): any;
        getByRole(role: string, opts?: { name?: string | RegExp }): any;
        getByPlaceholder(text: string): any;
      };
      getByRole(role: string, opts?: { name?: string | RegExp; exact?: boolean }): any;
      getByPlaceholder(text: string): any;
    };
  }>;
  installPlugin(harness: unknown, pluginDir: string, opts?: { force?: boolean }): Promise<string>;
  waitForActive(harness: unknown, name: string, timeoutMs?: number): Promise<void>;
  closeHarness(harness: unknown): Promise<void>;
}

describe.skipIf(!available)("pet headful electron e2e", () => {
  it("runs install, Coopanion render, multi-pet persistence, and scoped cleanup in one shell", async () => {
    const driver = (await import(pathToFileURL(DRIVER_PATH).href)) as ElectronDriver;
    const dataDir = path.join(HARNESS_ROOT, ".data", "penguin-pet-e2e");
    await rm(dataDir, { recursive: true, force: true });

    const harness = await driver.launchHarness({
      root: HARNESS_ROOT,
      dataDir,
      lang: "en",
      timeoutMs: 90_000,
    });
    const pageErrors: string[] = [];
    harness.window.on("pageerror", (err) => pageErrors.push(err.message));

    try {
      const { window, base, authHeaders } = harness;

      // 1. Install and activate all three pet plugins, and verify Cubism SDK vendor route.
      for (const dir of ["pet", "pet-live2d-coopanion", "pet-live2d-cubism"]) {
        const name = await driver.installPlugin(harness, path.join(REPO_ROOT, "plugins", dir), {
          force: true,
        });
        await driver.waitForActive(harness, name, 60_000);
      }

      const vendorRes = await fetch(
        `${base}/api/plugins/@penguinharness/pet-live2d-cubism/vendor/live2dcubismcore.js`,
        { headers: authHeaders },
      );
      expect(vendorRes.status).toBe(200);

      // 2. Open /pet onboarding, create Pet #1 with the Coopanion model, verify real WebGL canvas.
      await window.goto(`${base}/pet`, { waitUntil: "domcontentloaded" });
      await window
        .locator("[data-pet-onboarding-native]")
        .waitFor({ state: "visible", timeout: 30_000 });
      await window.locator('[data-pet-creator] [aria-label="Appearance"]').click();
      await window.getByRole("option", { name: /Sakana/ }).click();
      await window.getByPlaceholder("Pet name").fill("Sakana");
      await window.getByRole("button", { name: /Complete setup|Download & create/ }).click();

      // Wait for Coopanion download (if needed) + live desktop stage mount & ready figure.
      await window
        .locator('[data-pet-tab="overview"]')
        .waitFor({ state: "visible", timeout: 90_000 });
      const stage = window.locator('[data-pet-stage][data-pet-figure-ready="true"]').first();
      await stage.waitFor({ state: "visible", timeout: 60_000 });
      const canvasSize = await window
        .locator('[data-pet-driver-mount="@penguinharness/pet-live2d-coopanion"] canvas')
        .first()
        .evaluate((c: { width: number; height: number }) => ({ w: c.width, h: c.height }));
      expect(canvasSize.w).toBeGreaterThan(0);
      expect(canvasSize.h).toBeGreaterThan(0);

      // Verify /pet/embed bare workbench route renders cleanly with penguin-ui marker.
      await window.goto(`${base}/pet/embed`, { waitUntil: "domcontentloaded" });
      await window
        .locator('[data-pet-tab="overview"]')
        .waitFor({ state: "visible", timeout: 20_000 });
      const hasUiMarker = await window.locator("[data-penguin-ui]").count();
      expect(hasUiMarker).toBeGreaterThan(0);

      // 3. Create Pet #2, rename in Settings, feed on Overview, and verify persistence across reload.
      await window.goto(`${base}/pet`, { waitUntil: "domcontentloaded" });
      await window.locator("[data-pet-new-btn]").waitFor({ state: "visible", timeout: 20_000 });
      await window.locator("[data-pet-new-btn]").click();
      await window.locator("[data-pet-creator]").waitFor({ state: "visible", timeout: 20_000 });
      await window.getByPlaceholder("Pet name").fill("Mochi");
      await window.getByRole("button", { name: "Create pet" }).click();

      await window.locator("[data-pet-roster]").waitFor({ state: "visible", timeout: 60_000 });
      await window
        .locator("[data-pet-actor]")
        .nth(1)
        .waitFor({ state: "attached", timeout: 10_000 });
      expect(await window.locator("[data-pet-actor]").count()).toBe(2);

      // Rename Mochi -> Mochi2 in Settings.
      await window.getByRole("tab", { name: "Settings" }).click();
      await window
        .locator("[data-pet-identity-card]")
        .waitFor({ state: "visible", timeout: 15_000 });
      const identity = window.locator("[data-pet-identity-card]");
      await identity.locator("input").first().fill("Mochi2");
      await identity.getByRole("button", { name: "Save" }).click();

      // Feed once on Overview, then reload and verify persisted state via API + UI.
      await window.getByRole("tab", { name: "Overview" }).click();
      await window.getByRole("button", { name: "Feed +20" }).click();
      await window.locator("text=2 portions").waitFor({ state: "visible", timeout: 10_000 });

      await window.reload({ waitUntil: "domcontentloaded" });
      await window.locator("[data-pet-roster]").waitFor({ state: "visible", timeout: 30_000 });
      const stateAfterReload = (await (
        await fetch(`${base}/api/plugins/@penguinharness/pet/state`, { headers: authHeaders })
      ).json()) as {
        state: {
          shared?: { food?: number };
          pets?: Record<string, { name?: string; fullness?: number }>;
          pet?: unknown;
        };
      };
      expect(stateAfterReload.state.pet).toBeUndefined();
      const names = Object.values(stateAfterReload.state.pets ?? {})
        .map((p) => p.name)
        .sort();
      expect(names).toEqual(["Mochi2", "Sakana"]);
      expect(stateAfterReload.state.shared?.food).toBe(2);

      // 4. Danger Zone scoped delete of Mochi2 -> Sakana & pantry remain, no ghost resurrection.
      await window.getByRole("tab", { name: "Shared & Data" }).click();
      await window.locator("[data-pet-danger-zone]").waitFor({ state: "visible", timeout: 15_000 });
      await window.getByRole("checkbox", { name: "Delete pet (Mochi2)" }).click();
      await window.locator("[data-pet-danger-clean]").click();
      await window
        .getByRole("dialog")
        .getByRole("button", { name: /^(Clean|Delete pet)$/ })
        .click();
      await window.locator("[data-pet-roster]").waitFor({ state: "hidden", timeout: 15_000 });
      await window
        .locator("[data-pet-actor]")
        .nth(1)
        .waitFor({ state: "detached", timeout: 10_000 });

      // Wait past one 3s stage poll cycle to verify deleted pet never resurrects.
      await window.waitForTimeout(3_500);
      expect(await window.locator("[data-pet-actor]").count()).toBe(1);

      // Delete final pet -> returns cleanly to onboarding empty state with 0 stage actors.
      await window
        .getByRole("checkbox", { name: /Reset current pet|Delete pet \(Sakana\)/ })
        .click();
      await window.locator("[data-pet-danger-clean]").click();
      await window
        .getByRole("dialog")
        .getByRole("button", { name: /^(Clean|Delete pet)$/ })
        .click();
      await window
        .locator("[data-pet-onboarding-native]")
        .waitFor({ state: "visible", timeout: 15_000 });
      await window
        .locator("[data-pet-actor]")
        .first()
        .waitFor({ state: "detached", timeout: 10_000 });
      expect(await window.locator("[data-pet-actor]").count()).toBe(0);

      expect(pageErrors).toEqual([]);
    } finally {
      await driver.closeHarness(harness);
      await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }, 240_000);
});
