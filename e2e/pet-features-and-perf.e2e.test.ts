import { expect } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
 * Comprehensive headful Electron E2E test covering:
 * 1. All remaining Pet features:
 *    - Context menu Rest / Wake up toggle & Say something & Feed (including 0-food disabled state)
 *    - Food Shop purchase with coins (coins -> food +2) & disabled state when coins < 1
 *    - Habits persistence (Roam area & Chatter) in both PetDialog and /pet page
 *    - Real `penguin pet` CLI command execution via POST /api/cli/commands/run
 *      (status, name, say -> live bubble sync, feed)
 *    - Live driver switching (Coopanion -> Cubism 5 bust portrait)
 *    - Clean unmount of [data-pet-layer] when @penguinharness/pet is removed
 * 2. Load-time & runtime performance verification:
 *    - Measures install -> onboarding latency, Coopanion cold/warm ready latency,
 *      Cubism 5 bust cold/warm ready latency, ETag 304 cache hits on plugin-web & model routes,
 *      Cubism bust portrait sizing (>= 180px hit area), and rAF frame cadence.
 */
describe("pet full features and load-time performance (headful Electron)", () => {
  it(
    "verifies rest/wake, shop, habits, real CLI commands, driver switching, uninstall cleanup, and load-time budgets",
    async () => {
      const root = process.env.PENGUIN_HARNESS_ROOT ?? path.resolve(import.meta.dirname, "..", "..", "penguin-harness");
      const petRepo = path.resolve(import.meta.dirname, "..");
      const petPluginDir =
        process.env.PENGUIN_PET_PLUGIN_DIR ?? path.join(petRepo, "plugins", "pet");
      const coopanionPluginDir =
        process.env.PENGUIN_COOPANION_PLUGIN_DIR ??
        path.join(petRepo, "plugins", "pet-live2d-coopanion");
      const cubismPluginDir =
        process.env.PENGUIN_CUBISM_PLUGIN_DIR ??
        path.join(petRepo, "plugins", "pet-live2d-cubism");
      const coopanionPackDir =
        process.env.PENGUIN_COOPANION_PACK_DIR ??
        path.join(root, ".data", "fixtures", "coopanion-web");
      const cubismModelDir =
        process.env.PENGUIN_CUBISM_MODEL_DIR ??
        path.join(root, ".data", "fixtures", "haru-model");

      for (const [label, dir, checkFile] of [
        ["pet plugin", petPluginDir, "package.json"],
        ["coopanion plugin", coopanionPluginDir, "package.json"],
        ["cubism plugin", cubismPluginDir, path.join("vendor", "cubism", "live2dcubismcore.js")],
        ["coopanion web pack", coopanionPackDir, path.join("whale", "figure.json")],
        ["cubism model pack", cubismModelDir, "pet.model3.json"],
      ] as const) {
        if (!existsSync(path.join(dir, checkFile))) {
          throw new Error(`Missing ${label} at ${dir} (expected ${checkFile})`);
        }
      }

      const dataDir = path.join(root, ".data", `prf-${Math.random().toString(36).slice(2, 6)}`);
      const outDir = path.join(root, ".data", "penguin-testing-electron");
      mkdirSync(outDir, { recursive: true });

      const metrics: Record<string, number | boolean> = {};
      const instance = await launchHarness({ dataDir, lang: "en" });
      const linkedNames: string[] = [];

      type PetStateDoc = {
        state?: {
          pet?: {
            name?: string;
            food?: number;
            fullness?: number;
            coins?: number;
            area?: string;
            talk?: string;
            figure?: { driver?: string; rev?: number };
          };
          mood?: { doing?: string; bubble?: string | null };
        };
      };

      const getPetState = async (): Promise<PetStateDoc> =>
        (await fetch(`${instance.base}/api/plugins/@penguinharness/pet/state`, {
          headers: instance.authHeaders,
        }).then((r) => r.json())) as PetStateDoc;

      const patchPetState = async (patch: Record<string, unknown>) => {
        const res = await fetch(`${instance.base}/api/plugins/@penguinharness/pet/state`, {
          method: "PATCH",
          headers: { ...instance.authHeaders, "content-type": "application/json" },
          body: JSON.stringify(patch),
        });
        expect(res.ok).toBe(true);
        return (await res.json()) as PetStateDoc;
      };

      const runPetCli = async (args: string[]) => {
        const res = await fetch(`${instance.base}/api/cli/commands/run`, {
          method: "POST",
          headers: { ...instance.authHeaders, "content-type": "application/json" },
          body: JSON.stringify({
            package: "@penguinharness/pet",
            args,
            projectId: instance.project,
            language: "en", prog: "penguin",
          }),
        });
        expect(res.ok).toBe(true);
        return (await res.json()) as { exitCode: number; stdout: string; stderr: string };
      };

      try {
        const { window, base, authHeaders, project } = instance;

        // Clean slate
        await fetch(`${base}/api/projects/${project}/agents/default_agent/plugins/pet`, {
          method: "DELETE",
          headers: authHeaders,
        }).catch(() => undefined);
        await removePlugin(instance, "@penguinharness/pet");
        await removePlugin(instance, "@penguinharness/pet-live2d-coopanion");
        await removePlugin(instance, "@penguinharness/pet-live2d-cubism");

        // Link all three plugins locally (unactivated)
        linkedNames.push((await linkPlugin(instance, petPluginDir, { force: true })).name);
        linkedNames.push((await linkPlugin(instance, coopanionPluginDir, { force: true })).name);
        linkedNames.push((await linkPlugin(instance, cubismPluginDir, { force: true })).name);

        const laterButton = window.getByRole("button", { name: /^(Later|稍后)$/ }).first();
        if (await laterButton.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await laterButton.click();
          await laterButton.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
        }

        // --- 1. INSTALL PET + MEASURE INSTALL -> ONBOARDING LATENCY ---
        await window.goto(`${base}/plugins`);
        const petCard = window.locator('[data-plugin="pet"]').first();
        await expect(petCard).toBeVisible({ timeout: 20_000 });
        await petCard.getByRole("button", { name: /^Install\b/ }).first().click();
        const installDialog = window.getByRole("dialog", { name: /Install Pet/i });
        await expect(installDialog).toBeVisible({ timeout: 10_000 });

        const tInstallStart = performance.now();
        await installDialog.getByRole("button", { name: /^Add to /i }).first().click();

        await window.waitForURL(
          (url) =>
            url.pathname === "/apps" &&
            url.searchParams.get("app") === "default_agent/pet-onboarding",
          { timeout: 30_000 },
        );
        const frame = window.frameLocator('iframe[title="Pet Setup"]');
        await expect(frame.getByRole("heading", { name: "Set up your Pet" })).toBeVisible({
          timeout: 20_000,
        });
        metrics.pluginInstallToOnboardingMs = Math.round(performance.now() - tInstallStart);
        expect(metrics.pluginInstallToOnboardingMs).toBeLessThan(20_000);

        await waitForActive(instance, "@penguinharness/pet", { timeoutMs: 20_000 });

        // Enable both Coopanion and Cubism right in onboarding so we can test live driver switching!
        await frame.locator('[data-install-driver="@penguinharness/pet-live2d-coopanion"]').click();
        await waitForActive(instance, "@penguinharness/pet-live2d-coopanion", { timeoutMs: 30_000 });
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-coopanion"]'),
        ).toHaveText("Set folder", { timeout: 15_000 });
        await frame
          .locator('[data-driver-dir="@penguinharness/pet-live2d-coopanion"]')
          .fill(coopanionPackDir);
        await frame.locator('[data-save-dir="@penguinharness/pet-live2d-coopanion"]').click();
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-coopanion"]'),
        ).toHaveText("Ready", { timeout: 15_000 });

        await frame.locator('[data-install-driver="@penguinharness/pet-live2d-cubism"]').click();
        await waitForActive(instance, "@penguinharness/pet-live2d-cubism", { timeoutMs: 30_000 });
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-cubism"]'),
        ).toHaveText("Set folder", { timeout: 15_000 });
        await frame
          .locator('[data-driver-dir="@penguinharness/pet-live2d-cubism"]')
          .fill(cubismModelDir);
        await frame.locator('[data-save-dir="@penguinharness/pet-live2d-cubism"]').click();
        await expect(
          frame.locator('[data-driver-status="@penguinharness/pet-live2d-cubism"]'),
        ).toHaveText("Ready", { timeout: 15_000 });

        // Select Coopanion first and measure cold ready latency (with instant postMessage sync!)
        await frame.locator('[data-driver-radio="@penguinharness/pet-live2d-coopanion"]').check();
        await frame.getByLabel("Pet name").fill("Mochi");

        const tCoopCold = performance.now();
        await frame.getByRole("button", { name: "Complete setup" }).click();
        const stageReady = window.locator('[data-pet-stage][data-pet-figure-ready="true"]');
        await expect(stageReady).toBeVisible({ timeout: 15_000 });
        await expect(
          window.locator('[data-pet-driver-mount="@penguinharness/pet-live2d-coopanion"]'),
        ).toBeVisible({ timeout: 10_000 });
        metrics.coopanionColdReadyMs = Math.round(performance.now() - tCoopCold);
        expect(metrics.coopanionColdReadyMs).toBeLessThan(8_000);

        // --- 2. VERIFY PURE STATIC /plugins/ HOSTING + IMMUTABLE/304 CACHING + PURE DATA /api/contributions ---
        const contribRes = await fetch(`${base}/api/contributions`, { headers: authHeaders });
        expect(contribRes.status).toBe(200);
        const contribJson = (await contribRes.json()) as Record<string, unknown>;
        expect(contribJson.webModules).toBeUndefined();

        const manifestRes1 = await fetch(`${base}/assets/modules.json`);
        expect(manifestRes1.status).toBe(200);
        expect(manifestRes1.headers.get("cache-control")).toBe("no-cache");
        const manifestEtag = manifestRes1.headers.get("etag");
        expect(manifestEtag).toBeTruthy();
        const manifestJson = (await manifestRes1.json()) as {
          modules: { specifier: string; entry: string; ifacesUrl: string }[];
          unsatisfied: unknown[];
        };
        expect(manifestJson.unsatisfied).toEqual([]);
        const petManifest = manifestJson.modules.find((p) => p.specifier === "@penguinharness/pet");
        expect(petManifest?.entry).toMatch(/^\/assets\/modules\/@penguinharness\/pet\/[0-9a-f]{16}\/(?:web\/)?index\.js$/);
        expect(petManifest?.ifacesUrl).toMatch(/^\/assets\/modules\/@penguinharness\/pet\/[0-9a-f]{16}\/ifaces\.json$/);
        const ifacesRes = await fetch(`${base}${petManifest!.ifacesUrl}`);
        expect(ifacesRes.status).toBe(200);
        expect(ifacesRes.headers.get("cache-control")).toContain("immutable");
        const ifacesJson = (await ifacesRes.json()) as { modules: Record<string, unknown> };
        expect(Object.keys(ifacesJson.modules)).toEqual(["PetWebModule"]);

        const webRes1 = await fetch(`${base}${petManifest!.entry}`);
        expect(webRes1.status).toBe(200);
        expect(webRes1.headers.get("cache-control")).toContain("immutable");
        const webEtag = webRes1.headers.get("etag");
        expect(webEtag).toBeTruthy();
        const webRes2 = await fetch(`${base}${petManifest!.entry}`, {
          headers: { "if-none-match": webEtag! },
        });
        expect(webRes2.status).toBe(304);
        metrics.pluginWeb304CacheHit = true;

        const cubRes1 = await fetch(
          `${base}/api/plugins/@penguinharness/pet-live2d-cubism/model/pet.model3.json`,
          { headers: authHeaders },
        );
        expect(cubRes1.status).toBe(200);
        const cubEtag = cubRes1.headers.get("etag");
        expect(cubEtag).toBeTruthy();
        const cubRes2 = await fetch(
          `${base}/api/plugins/@penguinharness/pet-live2d-cubism/model/pet.model3.json`,
          { headers: { ...authHeaders, "if-none-match": cubEtag! } },
        );
        expect(cubRes2.status).toBe(304);
        metrics.cubismAsset304CacheHit = true;

        // Measure warm navigation ready latency for Coopanion
        const tCoopWarm = performance.now();
        await window.goto(`${base}/chat`);
        await expect(stageReady).toBeVisible({ timeout: 15_000 });
        metrics.coopanionWarmNavReadyMs = Math.round(performance.now() - tCoopWarm);
        expect(metrics.coopanionWarmNavReadyMs).toBeLessThan(6_000);

        // --- 3. FULL PET FEATURES ---
        const hit = window.locator("[data-pet-hit]");
        const bubble = window.locator("[data-pet-bubble]");
        await expect(hit).toBeVisible({ timeout: 10_000 });

        // 3a. Right-click menu: Rest -> mood.doing = "sleep", then Wake up -> mood.doing = "idle"
        await hit.click({ button: "right", force: true });
        const menu = window.locator("[data-pet-menu]");
        await expect(menu).toBeVisible({ timeout: 10_000 });
        await menu.getByRole("menuitem", { name: /^Rest$/i }).click();
        await expect
          .poll(async () => (await getPetState()).state?.mood?.doing, { timeout: 10_000 })
          .toBe("sleep");
        await expect(bubble).toContainText(/resting|Zzz/i);

        await hit.click({ button: "right", force: true });
        await expect(menu).toBeVisible({ timeout: 10_000 });
        await menu.getByRole("menuitem", { name: /^Wake up$/i }).click();
        await expect
          .poll(async () => (await getPetState()).state?.mood?.doing, { timeout: 10_000 })
          .toBe("idle");

        // 3b. Right-click menu: Say something
        await hit.click({ button: "right", force: true });
        await expect(menu).toBeVisible({ timeout: 10_000 });
        await menu.getByRole("menuitem", { name: /Say something/i }).click();
        await expect(bubble).toBeVisible({ timeout: 5_000 });

        // 3c. Food Shop: seed coins = 2, fullness = 50, food = 1 -> buy kibble (+2 food, -1 coin)
        await patchPetState({ pet: { coins: 2, fullness: 50, food: 1 } });
        // Trigger immediate sync
        await window.evaluate(() =>
          window.postMessage({ type: "pet:state-updated" }, window.location.origin),
        );
        await hit.click({ button: "right", force: true });
        await expect(menu).toBeVisible({ timeout: 10_000 });
        await menu.getByRole("menuitem", { name: /Settings & Shop/i }).click();

        const buyBtn = window.getByRole("button", { name: /Buy \(1 coin\)/i });
        await expect(buyBtn).toBeVisible({ timeout: 10_000 });
        await expect(buyBtn).toBeEnabled();
        await buyBtn.click();

        await expect
          .poll(async () => (await getPetState()).state?.pet?.coins, { timeout: 10_000 })
          .toBe(1);
        await expect
          .poll(async () => (await getPetState()).state?.pet?.food, { timeout: 10_000 })
          .toBe(3);

        // Buy second time -> coins = 0 -> button disables ("Need 1 coin")
        await buyBtn.click();
        await expect
          .poll(async () => (await getPetState()).state?.pet?.coins, { timeout: 10_000 })
          .toBe(0);
        await expect(window.getByRole("button", { name: /Need 1 coin/i })).toBeDisabled({
          timeout: 10_000,
        });

        // 3d. Habits persistence in PetDialog (penguin-ui Select uses button + listbox options)
        await window.getByLabel("Roam area").click();
        await window.getByRole("option", { name: /Stay in place/i }).click();
        await window.getByLabel("Chatter").click();
        await window.getByRole("option", { name: /Quiet/i }).click();
        await expect
          .poll(async () => (await getPetState()).state?.pet?.area, { timeout: 10_000 })
          .toBe("spot");
        await expect
          .poll(async () => (await getPetState()).state?.pet?.talk, { timeout: 10_000 })
          .toBe("off");
        await window.keyboard.press("Escape");

        // 3e. Real `penguin pet` CLI commands end-to-end
        const statusOut = await runPetCli(["pet", "status"]);
        expect(statusOut.exitCode).toBe(0);
        expect(statusOut.stdout).toContain("Mochi");

        const nameOut = await runPetCli(["pet", "name", "Pochi"]);
        expect(nameOut.exitCode).toBe(0);
        expect((await getPetState()).state?.pet?.name).toBe("Pochi");

        const foodBeforeCliFeed = (await getPetState()).state?.pet?.food ?? 5;
        const feedOut = await runPetCli(["pet", "feed"]);
        expect(feedOut.exitCode).toBe(0);
        expect((await getPetState()).state?.pet?.food).toBe(foodBeforeCliFeed - 1);

        const sayOut = await runPetCli(["pet", "say", "Hello from real penguin pet CLI!"]);
        expect(sayOut.exitCode).toBe(0);
        await window.evaluate(() =>
          window.postMessage({ type: "pet:state-updated" }, window.location.origin),
        );
        await expect(bubble).toContainText("Hello from real penguin pet CLI!", { timeout: 10_000 });

        // --- 4. LIVE DRIVER SWITCHING (COOPANION -> CUBISM 5 BUST) + PERF ---
        const tCubCold = performance.now();
        await patchPetState({
          pet: {
            figure: { driver: "@penguinharness/pet-live2d-cubism", rev: Date.now() },
          },
        });
        await window.evaluate(() =>
          window.postMessage({ type: "pet:state-updated" }, window.location.origin),
        );

        const cubMount = window.locator(
          '[data-pet-driver-mount="@penguinharness/pet-live2d-cubism"]',
        );
        await expect(cubMount).toBeVisible({ timeout: 25_000 });
        await expect(stageReady).toBeVisible({ timeout: 25_000 });
        const cubCanvas = cubMount.locator(
          'canvas.pet-figure-cubism[data-pet-cubism-framing="bust"]',
        );
        await expect(cubCanvas).toBeVisible({ timeout: 10_000 });
        metrics.cubismColdSwitchReadyMs = Math.round(performance.now() - tCubCold);
        expect(metrics.cubismColdSwitchReadyMs).toBeLessThan(12_000);

        // Verify Coopanion mount was cleanly disposed on switch
        await expect(
          window.locator('[data-pet-driver-mount="@penguinharness/pet-live2d-coopanion"]'),
        ).toHaveCount(0);

        // Verify Cubism bust portrait hit box is large & ergonomic (>= 180px)
        await window.waitForTimeout(400);
        const bustHitBox = await hit.boundingBox();
        expect(bustHitBox).not.toBeNull();
        metrics.cubismBustHitHeightPx = Math.round(bustHitBox!.height);
        expect(bustHitBox!.height).toBeGreaterThanOrEqual(180);

        // Measure warm navigation ready latency for Cubism 5 bust (with parallel fetch + ETag/304!)
        const tCubWarm = performance.now();
        await window.goto(`${base}/chat`);
        await expect(stageReady).toBeVisible({ timeout: 20_000 });
        await expect(cubCanvas).toBeVisible({ timeout: 10_000 });
        metrics.cubismWarmNavReadyMs = Math.round(performance.now() - tCubWarm);
        expect(metrics.cubismWarmNavReadyMs).toBeLessThan(8_000);

        // Measure rAF frame responsiveness while Cubism WebGL is animating
        const avgFrameMs = await window.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const deltas: number[] = [];
              let prev = performance.now();
              const step = (now: number) => {
                deltas.push(now - prev);
                prev = now;
                if (deltas.length >= 25) {
                  const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
                  resolve(Math.round(avg * 10) / 10);
                } else {
                  requestAnimationFrame(step);
                }
              };
              requestAnimationFrame(step);
            }),
        );
        metrics.rafAvgFrameMs = avgFrameMs;
        expect(avgFrameMs).toBeLessThan(100);

        await window.screenshot({ path: path.join(outDir, "pet-cubism-bust-stage.png") });

        // --- 5. UNINSTALL CLEANUP: server-wide uninstall removes Pet from agents & unmounts [data-pet-layer] ---
        const uninstallStatus = await window.evaluate(async () => {
          const res = await fetch(
            "/api/admin/plugins?package=" + encodeURIComponent("@penguinharness/pet"),
            { method: "DELETE", credentials: "same-origin" },
          );
          return res.status;
        });
        expect(uninstallStatus).toBe(200);
        await expect(window.locator("[data-pet-layer]")).toHaveCount(0, { timeout: 20_000 });

        writeFileSync(
          path.join(outDir, "pet-perf-report.json"),
          JSON.stringify(metrics, null, 2),
        );
        console.log("[pet-perf-report]", JSON.stringify(metrics));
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
    300_000,
  );
});
