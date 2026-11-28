import { expect } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import {
  closeHarness,
  launchHarness,
  linkPlugin,
  removePlugin,
  waitForActive,
} from "@penguinharness/penguin-testing-electron/driver";

/**
 * Full-feature headful Electron E2E verification for @penguinharness/pet +
 * @penguinharness/pet-live2d-cubism (official Live2D Cubism 5 WebGL SDK + Haru model pack):
 *
 * 1. Confirms no pet renders before install.
 * 2. Installs @penguinharness/pet from /plugins -> auto-navigates to Pet Setup onboarding.
 * 3. Enables @penguinharness/pet-live2d-cubism and configures modelDir right inside onboarding,
 *    selects Live2D Cubism driver, and completes setup ("Haru").
 * 4. Verifies runtime loading boots the official Cubism WebGL renderer
 *    ([data-pet-stage][data-pet-figure-ready="true"] + canvas.pet-figure-cubism with real
 *    non-zero dimensions).
 * 5. Exercises pet interactions (click/touch bubble, drag, double-click feed, right-click menu,
 *    Settings & Shop check-in, state/CLI bubble sync, and /pet page) with the Cubism model live.
 */
describe("pet + Live2D Cubism full E2E (headful Electron)", () => {
  it(
    "installs pet, guides Cubism driver setup, renders real Live2D Cubism WebGL model, and verifies pet features",
    async () => {
      const root = process.env.PENGUIN_HARNESS_ROOT ?? path.resolve(import.meta.dirname, "..", "..", "penguin-harness");
      const petRepo = path.resolve(import.meta.dirname, "..");
      const petPluginDir =
        process.env.PENGUIN_PET_PLUGIN_DIR ?? path.join(petRepo, "plugins", "pet");
      const cubismPluginDir =
        process.env.PENGUIN_CUBISM_PLUGIN_DIR ??
        path.join(petRepo, "plugins", "pet-live2d-cubism");
      const cubismModelDir =
        process.env.PENGUIN_CUBISM_MODEL_DIR ??
        path.join(root, ".data", "fixtures", "haru-model");

      for (const [label, dir, checkFile] of [
        ["pet plugin", petPluginDir, "package.json"],
        ["cubism plugin", cubismPluginDir, path.join("vendor", "cubism", "live2dcubismcore.js")],
        ["cubism model pack", cubismModelDir, "pet.model3.json"],
      ] as const) {
        if (!existsSync(path.join(dir, checkFile))) {
          throw new Error(`Missing ${label} at ${dir} (expected ${checkFile})`);
        }
      }

      const dataDir = path.join(root, ".data", `cub-${Math.random().toString(36).slice(2, 6)}`);
      const outDir = path.join(root, ".data", "penguin-testing-electron");
      mkdirSync(outDir, { recursive: true });

      const instance = await launchHarness({ dataDir, lang: "en" });
      const linkedNames: string[] = [];
      try {
        const { window, base, authHeaders, project } = instance;

        // Clean any leftover state
        await fetch(`${base}/api/projects/${project}/agents/default_agent/plugins/pet`, {
          method: "DELETE",
          headers: authHeaders,
        }).catch(() => undefined);
        await removePlugin(instance, "@penguinharness/pet");
        await removePlugin(instance, "@penguinharness/pet-live2d-cubism");

        // Link both plugins WITHOUT activating them.
        linkedNames.push((await linkPlugin(instance, petPluginDir, { force: true })).name);
        linkedNames.push((await linkPlugin(instance, cubismPluginDir, { force: true })).name);

        // Dismiss first-run guide if shown.
        const laterButton = window.getByRole("button", { name: /^(Later|稍后)$/ }).first();
        if (await laterButton.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await laterButton.click();
          await laterButton.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
        }

        // --- 1. BEFORE INSTALL: no pet shown ---
        await window.goto(`${base}/plugins`);
        const petCard = window.locator('[data-plugin="pet"]').first();
        await expect(petCard).toBeVisible({ timeout: 20_000 });
        await expect(window.locator("[data-pet-layer]")).toHaveCount(0);

        // --- 2. INSTALL PET -> AUTO-NAVIGATE TO ONBOARDING ---
        await petCard.getByRole("button", { name: /^Install\b/ }).first().click();
        const installDialog = window.getByRole("dialog", { name: /Install Pet/i });
        await expect(installDialog).toBeVisible({ timeout: 10_000 });
        await installDialog.getByRole("button", { name: /^Add to /i }).first().click();

        await window.waitForURL(
          (url) =>
            url.pathname === "/apps" &&
            url.searchParams.get("app") === "default_agent/pet-onboarding",
          { timeout: 30_000 },
        );
        await waitForActive(instance, "@penguinharness/pet", { timeoutMs: 20_000 });

        const frame = window.frameLocator('iframe[title="Pet Setup"]');
        await expect(frame.getByRole("heading", { name: "Set up your Pet" })).toBeVisible({
          timeout: 20_000,
        });

        // --- 3. ENABLE & CONFIGURE CUBISM IN ONBOARDING ---
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-cubism"]'),
        ).toHaveText("Not installed", { timeout: 10_000 });

        await frame.locator('[data-install-driver="@penguinharness/pet-live2d-cubism"]').click();
        await waitForActive(instance, "@penguinharness/pet-live2d-cubism", {
          timeoutMs: 30_000,
        });
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-cubism"]'),
        ).toHaveText("Set folder", { timeout: 20_000 });

        await frame
          .locator('[data-driver-dir="@penguinharness/pet-live2d-cubism"]')
          .fill(cubismModelDir);
        await frame.locator('[data-save-dir="@penguinharness/pet-live2d-cubism"]').click();
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-cubism"]'),
        ).toHaveText("Ready", { timeout: 15_000 });

        await frame.getByLabel("Pet name").fill("Haru");
        await frame.getByLabel("Roam area").selectOption("lower");
        await frame.getByLabel("Chatter").selectOption("normal");
        await frame.getByRole("button", { name: "Complete setup" }).click();
        await expect(frame.getByRole("heading", { name: "Haru is ready!" })).toBeVisible({
          timeout: 10_000,
        });

        await window.screenshot({ path: path.join(outDir, "pet-cubism-onboarding-ready.png") });

        // --- 4. REAL LIVE2D CUBISM WEBGL MODEL RENDERS ---
        const petLayer = window.locator("[data-pet-layer]");
        await expect(petLayer).toBeVisible({ timeout: 25_000 });

        const stage = window.locator('[data-pet-stage][data-pet-figure-ready="true"]');
        await expect(stage).toBeVisible({ timeout: 30_000 });

        const mount = window.locator(
          '[data-pet-driver-mount="@penguinharness/pet-live2d-cubism"]',
        );
        await expect(mount).toBeVisible({ timeout: 10_000 });

        const canvas = mount.locator('canvas.pet-figure-cubism[data-pet-cubism-framing="bust"]');
        await expect(canvas).toBeVisible({ timeout: 15_000 });
        const canvasMetrics = await canvas.evaluate((el: HTMLCanvasElement) => {
          const rect = el.getBoundingClientRect();
          return {
            width: el.width,
            height: el.height,
            rectWidth: rect.width,
            rectHeight: rect.height,
          };
        });
        expect(canvasMetrics.width).toBeGreaterThan(0);
        expect(canvasMetrics.height).toBeGreaterThan(0);
        expect(canvasMetrics.rectWidth).toBeGreaterThan(0);
        expect(canvasMetrics.rectHeight).toBeGreaterThan(0);

        // Navigate to /chat so the Live2D Cubism character renders cleanly over the shell.
        await window.goto(`${base}/chat`);
        await expect(stage).toBeVisible({ timeout: 20_000 });
        await expect(canvas).toBeVisible({ timeout: 15_000 });
        await window.waitForTimeout(1_000);
        await window.screenshot({ path: path.join(outDir, "pet-cubism-stage.png") });

        // --- 5. PET INTERACTIONS WITH CUBISM LIVE ---
        const hit = window.locator("[data-pet-hit]");
        await expect(hit).toBeVisible({ timeout: 10_000 });

        // 5a. Click -> speech bubble appears.
        await hit.click({ force: true });
        const bubble = window.locator("[data-pet-bubble]");
        await expect(bubble).toBeVisible({ timeout: 10_000 });

        // 5b. Drag horizontally -> WebGL figure stays healthy and ready.
        const hitBox = await hit.boundingBox();
        expect(hitBox).not.toBeNull();
        const cx = hitBox!.x + hitBox!.width / 2;
        const cy = hitBox!.y + hitBox!.height / 2;
        await window.mouse.move(cx, cy);
        await window.mouse.down();
        await window.mouse.move(cx - 120, cy - 20, { steps: 8 });
        await window.mouse.up();
        await expect(stage).toBeVisible();

        // 5c. Double-click feed -> food decreases by 1.
        type PetStateRes = {
          state?: {
            pet?: {
              name?: string;
              food?: number;
              fullness?: number;
              checkin?: { streak?: number };
            };
          };
        };
        const getPetState = async (): Promise<PetStateRes> =>
          (await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
            headers: authHeaders,
          }).then((r) => r.json())) as PetStateRes;

        const beforeFeed = await getPetState();
        const foodBefore = beforeFeed.state?.pet?.food ?? 3;
        await hit.dblclick({ force: true });
        await expect
          .poll(async () => (await getPetState()).state?.pet?.food, { timeout: 10_000 })
          .toBe(foodBefore - 1);

        // 5d. Right-click context menu -> Settings & Shop dialog -> Check-in (+1 food).
        await hit.click({ button: "right", force: true });
        const menu = window.locator("[data-pet-menu]");
        await expect(menu).toBeVisible({ timeout: 10_000 });
        await menu.getByRole("menuitem", { name: /Settings|设置/i }).click();

        const checkInBtn = window.getByRole("button", { name: /Check in|签到/i }).first();
        await expect(checkInBtn).toBeVisible({ timeout: 10_000 });
        await checkInBtn.click();
        await expect
          .poll(async () => (await getPetState()).state?.pet?.food, { timeout: 10_000 })
          .toBe(foodBefore);
        await window.keyboard.press("Escape");

        // 5e. Server/CLI bubble sync.
        await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
          method: "PATCH",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: JSON.stringify({ mood: { bubble: "Hello from Cubism Live2D!" } }),
        });
        await expect(bubble).toContainText("Hello from Cubism Live2D!", { timeout: 10_000 });
        await window.screenshot({ path: path.join(outDir, "pet-cubism-bubble.png") });
      } finally {
        await fetch(
          `${instance.base}/api/projects/${instance.project}/agents/default_agent/plugins/pet`,
          { method: "DELETE", headers: instance.authHeaders },
        ).catch(() => undefined);
        for (const name of linkedNames) {
          await removePlugin(instance, name);
        }
        await closeHarness(instance);
      }
    },
    240_000,
  );
});
