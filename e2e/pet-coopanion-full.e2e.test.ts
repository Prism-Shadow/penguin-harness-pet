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
 * @penguinharness/pet-live2d-coopanion:
 *
 * 1. Confirms no pet renders before install.
 * 2. Installs @penguinharness/pet from /plugins -> auto-navigates to Pet Setup onboarding.
 * 3. Verifies onboarding prompts Live2D driver installation (Coopanion & Cubism "Not installed").
 * 4. Enables @penguinharness/pet-live2d-coopanion and configures packDir right inside onboarding,
 *    then completes setup ("Mochi").
 * 5. Verifies runtime loading of external ./web bundles mounts [data-pet-layer] and boots the
 *    real Coopanion whale figure ([data-pet-stage][data-pet-figure-ready="true"]).
 * 6. Exercises pet interactions: click/touch speech bubble, drag, double-click feed, right-click
 *    context menu, Settings & Shop dialog check-in, state/CLI bubble sync, and /pet page.
 */
describe("pet + Coopanion Live2D full E2E (headful Electron)", () => {
  it(
    "installs pet, guides Coopanion driver setup, renders real Coopanion figure, and verifies pet features",
    async () => {
      const root = process.env.PENGUIN_HARNESS_ROOT ?? path.resolve(import.meta.dirname, "..", "..", "penguin-harness");
      const petRepo = path.resolve(import.meta.dirname, "..");
      const petPluginDir =
        process.env.PENGUIN_PET_PLUGIN_DIR ?? path.join(petRepo, "plugins", "pet");
      const coopanionPluginDir =
        process.env.PENGUIN_COOPANION_PLUGIN_DIR ??
        path.join(petRepo, "plugins", "pet-live2d-coopanion");
      const coopanionPackDir =
        process.env.PENGUIN_COOPANION_PACK_DIR ??
        path.join(root, ".data", "fixtures", "coopanion-web");

      for (const [label, dir, checkFile] of [
        ["pet plugin", petPluginDir, "package.json"],
        ["coopanion plugin", coopanionPluginDir, "package.json"],
        ["coopanion web pack", coopanionPackDir, path.join("whale", "figure.json")],
      ] as const) {
        if (!existsSync(path.join(dir, checkFile))) {
          throw new Error(`Missing ${label} at ${dir} (expected ${checkFile})`);
        }
      }

      const dataDir = path.join(root, ".data", `cop-${Math.random().toString(36).slice(2, 6)}`);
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
        await removePlugin(instance, "@penguinharness/pet-live2d-coopanion");

        // Link both plugins into the throwaway prefix WITHOUT activating them.
        linkedNames.push((await linkPlugin(instance, petPluginDir, { force: true })).name);
        linkedNames.push((await linkPlugin(instance, coopanionPluginDir, { force: true })).name);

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

        const preState = await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
          headers: authHeaders,
        });
        expect(preState.status).toBe(404);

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

        // --- 3. MODEL DROPDOWN + ENGINE BADGE ---
        const modelSelect = frame.locator("[data-model-select]");
        await expect(modelSelect).toBeVisible({ timeout: 15_000 });
        await expect(frame.locator("[data-selected-engine-badge]")).toHaveText("Coopanion", {
          timeout: 15_000,
        });

        await window.screenshot({ path: path.join(outDir, "pet-coopanion-onboarding-prompt.png") });

        // --- 4. USE MY OWN MODEL -> LOAD COOPANION FOLDER, VERIFY LOCAL PREVIEW & CHARACTER ---
        await modelSelect.selectOption("custom");
        await expect(frame.locator("[data-custom-model-panel]")).toBeVisible();
        await frame.locator("[data-custom-engine]").selectOption("coopanion");
        await frame.locator("[data-custom-dir]").fill(coopanionPackDir);
        await frame.locator("[data-custom-load]").click();

        await waitForActive(instance, "@penguinharness/pet-live2d-coopanion", {
          timeoutMs: 30_000,
        });
        await expect(frame.locator("#custom-status-pill")).toHaveText("Ready", { timeout: 15_000 });
        // Character discovery pills appear for whale & coo; select whale and verify local thumbnail preview loads.
        await expect(frame.locator('[data-character-option="whale"]')).toBeVisible({
          timeout: 10_000,
        });
        await frame.locator('[data-character-option="whale"]').click();
        const previewImg = frame.locator("[data-preview-img]");
        await expect(previewImg).toBeVisible({ timeout: 10_000 });
        const previewWidth = await previewImg.evaluate(
          (img: HTMLImageElement) => img.naturalWidth,
        );
        expect(previewWidth).toBeGreaterThan(0);

        await frame.getByLabel("Pet name").fill("Mochi");
        await frame.getByLabel("Roam area").selectOption("lower");
        await frame.getByLabel("Chatter").selectOption("normal");
        await frame.getByRole("button", { name: "Complete setup" }).click();
        await expect(frame.getByRole("heading", { name: "Mochi is ready!" })).toBeVisible({
          timeout: 10_000,
        });

        await window.screenshot({ path: path.join(outDir, "pet-coopanion-onboarding-ready.png") });

        // --- 5. REAL COOPANION FIGURE RENDERS IN LIVE ELECTRON WINDOW ---
        const petLayer = window.locator("[data-pet-layer]");
        await expect(petLayer).toBeVisible({ timeout: 25_000 });

        const stage = window.locator('[data-pet-stage][data-pet-figure-ready="true"]');
        await expect(stage).toBeVisible({ timeout: 30_000 });

        const mount = window.locator(
          '[data-pet-driver-mount="@penguinharness/pet-live2d-coopanion"]',
        );
        await expect(mount).toBeVisible({ timeout: 10_000 });
        const renderedChildren = await mount.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const hasVisual = el.querySelectorAll("canvas, svg, img, div").length > 0;
          return { width: rect.width, height: rect.height, hasVisual };
        });
        expect(renderedChildren.width).toBeGreaterThan(0);
        expect(renderedChildren.height).toBeGreaterThan(0);
        expect(renderedChildren.hasVisual).toBe(true);

        // Navigate to /chat so the Coopanion pet overlay is clearly visible over the main shell.
        await window.goto(`${base}/chat`);
        await expect(stage).toBeVisible({ timeout: 20_000 });
        // Give animation frames a moment to paint the figure cleanly.
        await window.waitForTimeout(800);
        await window.screenshot({ path: path.join(outDir, "pet-coopanion-stage.png") });

        // --- 6. PET INTERACTIONS ---
        const hit = window.locator("[data-pet-hit]");
        await expect(hit).toBeVisible({ timeout: 10_000 });

        // 6a. Click / touch -> speech bubble appears (or Coopanion touch emits bubble).
        await hit.click({ force: true });
        const bubble = window.locator("[data-pet-bubble]");
        await expect(bubble).toBeVisible({ timeout: 10_000 });
        const clickBubbleText = ((await bubble.textContent()) ?? "").trim();
        expect(clickBubbleText.length).toBeGreaterThan(0);

        // 6b. Drag horizontally -> figure stays healthy and ready.
        const hitBox = await hit.boundingBox();
        expect(hitBox).not.toBeNull();
        const cx = hitBox!.x + hitBox!.width / 2;
        const cy = hitBox!.y + hitBox!.height / 2;
        await window.mouse.move(cx, cy);
        await window.mouse.down();
        await window.mouse.move(cx - 120, cy - 20, { steps: 8 });
        await window.mouse.up();
        await expect(stage).toBeVisible();

        // 6c. Double-click feed -> food decreases by 1, fullness increases (max 100).
        type PetStateRes = {
          state?: {
            pet?: {
              name?: string;
              food?: number;
              fullness?: number;
              checkin?: { streak?: number; last?: string };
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

        // 6d. Right-click context menu -> open Settings & Shop dialog -> daily Check-in (+1 food).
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
        await expect
          .poll(async () => (await getPetState()).state?.pet?.checkin?.streak, { timeout: 10_000 })
          .toBe(1);

        await window.screenshot({ path: path.join(outDir, "pet-coopanion-dialog.png") });
        await window.keyboard.press("Escape");

        // 6e. Server / CLI state sync -> speech bubble displays live message.
        const cliRes = (await fetch(`${base}/api/cli/commands`, {
          headers: authHeaders,
        }).then((r) => r.json())) as { commands?: Array<{ key?: string; package?: string }> };
        expect((cliRes.commands ?? []).some((c) => c.key?.startsWith("pet.") || c.package === "@penguinharness/pet")).toBe(true);

        await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
          method: "PATCH",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: JSON.stringify({ mood: { bubble: "Hello from Coopanion E2E!" } }),
        });
        await expect(bubble).toContainText("Hello from Coopanion E2E!", { timeout: 10_000 });

        // 6f. /pet dashboard page contributed by PetWebModule works at runtime.
        await window.goto(`${base}/pet`);
        const petPage = window.locator("[data-pet-page]");
        await expect(petPage).toBeVisible({ timeout: 15_000 });
        await expect(petPage.getByRole("heading", { name: "Mochi" })).toBeVisible();
        await window.screenshot({ path: path.join(outDir, "pet-coopanion-page.png") });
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
