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
 * Headful Electron E2E test for @penguinharness/pet installation and onboarding:
 *
 * 1. Links @penguinharness/pet into a fresh throwaway desktop shell (discoverable on /plugins,
 *    not yet installed on any Agent or active on the server).
 * 2. Verifies NO pet is shown before clicking installation (no [data-pet-layer] in DOM, Pet
 *    server module absent from /api/contributions, /api/plugins/@penguinharness/pet/state 404,
 *    and no pet-onboarding workbench on default_agent).
 * 3. Clicks Install on the Pet plugin card in the Plugins UI and adds it to the Default agent.
 * 4. Verifies the pet plugin becomes active and the app navigates automatically to the
 *    pet-onboarding workbench ("Pet Setup"), then completes pet setup and verifies state
 *    persistence via /api/plugins/@penguinharness/pet/state.
 */
describe("pet plugin install and onboarding workbench (headful Electron)", () => {
  it(
    "shows no pet before install, then installs pet and navigates to the onboarding workbench",
    async () => {
      const root = process.env.PENGUIN_HARNESS_ROOT ?? path.resolve(import.meta.dirname, "..", "..", "penguin-harness");
      const petPluginDir =
        process.env.PENGUIN_PET_PLUGIN_DIR ??
        path.resolve(import.meta.dirname, "..", "plugins", "pet");
      if (!existsSync(path.join(petPluginDir, "package.json"))) {
        throw new Error(
          `Pet plugin directory not found at ${petPluginDir}. Set PENGUIN_PET_PLUGIN_DIR to the built @penguinharness/pet directory.`,
        );
      }

      const dataDir = path.join(root, ".data", `pet-${Math.random().toString(36).slice(2, 6)}`);
      const outDir = path.join(root, ".data", "penguin-testing-electron");
      mkdirSync(outDir, { recursive: true });

      const instance = await launchHarness({ dataDir, lang: "en" });
      let linkedName: string | null = null;
      try {
        const { window, base, authHeaders, project } = instance;

        // Ensure clean starting state in case dataDir was reused from an earlier run.
        await fetch(`${base}/api/projects/${project}/agents/default_agent/plugins/pet`, {
          method: "DELETE",
          headers: authHeaders,
        }).catch(() => undefined);
        await removePlugin(instance, "@penguinharness/pet");

        // Link @penguinharness/pet into the throwaway prefix WITHOUT activating it.
        const linked = await linkPlugin(instance, petPluginDir, { force: true });
        linkedName = linked.name;

        // Dismiss the first-run model provider guide if present so the shell is unobstructed.
        const laterButton = window.getByRole("button", { name: /^(Later|稍后)$/ }).first();
        if (await laterButton.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await laterButton.click();
          await laterButton.waitFor({ state: "hidden", timeout: 5_000 }).catch(() => undefined);
        }

        // Open the Plugins page in the Electron window.
        await window.goto(`${base}/plugins`);
        const petCard = window.locator('[data-plugin="pet"]').first();
        await expect(petCard).toBeVisible({ timeout: 20_000 });

        // --- BEFORE CLICKING INSTALLATION ---
        // 1. No pet overlay/layer is rendered in the DOM.
        await expect(window.locator("[data-pet-layer]")).toHaveCount(0);

        // 2. Pet server module is NOT active yet.
        const preStateRes = await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
          headers: authHeaders,
        });
        expect(preStateRes.status).toBe(404);

        const preContrib = (await fetch(`${base}/api/contributions`, {
          headers: authHeaders,
        }).then((r) => r.json())) as { modules?: string[] };
        expect(preContrib.modules ?? []).not.toContain("Pet");

        // 3. No onboarding workbench is installed on default_agent yet.
        const preWb = (await fetch(
          `${base}/api/projects/${project}/agents/default_agent/workbenches`,
          { headers: authHeaders },
        ).then((r) => r.json())) as { workbenches?: Array<{ id: string }> };
        expect((preWb.workbenches ?? []).map((w) => w.id)).not.toContain("pet-onboarding");

        await window.screenshot({ path: path.join(outDir, "pet-before-install.png") });

        // --- CLICK INSTALLATION IN THE PLUGINS UI ---
        const installBtn = petCard.getByRole("button", { name: /^Install\b/ }).first();
        await expect(installBtn).toBeVisible();
        await expect(installBtn).toBeEnabled();
        await installBtn.click();

        const installDialog = window.getByRole("dialog", { name: /Install Pet/i });
        await expect(installDialog).toBeVisible({ timeout: 10_000 });

        const addBtn = installDialog.getByRole("button", { name: /^Add to /i }).first();
        await expect(addBtn).toBeVisible({ timeout: 10_000 });
        await expect(addBtn).toBeEnabled();
        await addBtn.click();

        // --- AFTER CLICKING INSTALLATION ---
        // 1. Automatically navigates to the onboarding workbench in App Center.
        await window.waitForURL(
          (url) =>
            url.pathname === "/apps" &&
            url.searchParams.get("app") === "default_agent/pet-onboarding",
          { timeout: 30_000 },
        );

        // 2. The Pet server module is active and serves its state route.
        await waitForActive(instance, linkedName, { timeoutMs: 20_000 });

        const postContrib = (await fetch(`${base}/api/contributions`, {
          headers: authHeaders,
        }).then((r) => r.json())) as { modules?: string[] };
        expect(postContrib.modules ?? []).toContain("Pet");

        const postStateRes = await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
          headers: authHeaders,
        });
        expect(postStateRes.status).toBe(200);

        // 3. The onboarding workbench iframe renders the dropdown + preview model-centric UI.
        const onboardingFrame = window.frameLocator('iframe[title="Pet Setup"]');
        await expect(
          onboardingFrame.getByRole("heading", { name: "Set up your Pet" }),
        ).toBeVisible({ timeout: 20_000 });

        const modelSelect = onboardingFrame.locator("[data-model-select]");
        await expect(modelSelect).toBeVisible({ timeout: 15_000 });
        await expect(onboardingFrame.locator("[data-selected-engine-badge]")).toHaveText(
          "Coopanion",
          { timeout: 15_000 },
        );
        await expect(onboardingFrame.locator("[data-official-preview-link]")).toBeVisible();
        await expect(onboardingFrame.locator("[data-preview-box]")).toBeVisible();

        await window.screenshot({ path: path.join(outDir, "pet-onboarding-models.png") });

        // Switch dropdown to a Live2D Cubism 5 model and confirm engine badge updates.
        await modelSelect.selectOption("cubism-haru");
        await expect(onboardingFrame.locator("[data-selected-engine-badge]")).toHaveText(
          "Live2D Cubism 5",
        );

        // 4. Choose "Leave blank / Ask Agent", verify Agent prompt panel, and complete setup without a model.
        await modelSelect.selectOption("blank");
        await expect(onboardingFrame.locator("[data-blank-agent-panel]")).toBeVisible();
        await expect(onboardingFrame.locator("[data-agent-prompt]")).toContainText(
          "@penguinharness/pet",
        );
        await expect(onboardingFrame.locator("[data-copy-agent-prompt]")).toBeVisible();

        await window.screenshot({ path: path.join(outDir, "pet-onboarding-blank-agent.png") });

        await onboardingFrame.getByLabel("Pet name").fill("Mochi");
        await onboardingFrame.getByLabel("Roam area").selectOption("lower");
        await onboardingFrame.getByLabel("Chatter").selectOption("chatty");
        await onboardingFrame.getByRole("button", { name: "Complete setup" }).click();

        await expect(
          onboardingFrame.getByRole("heading", { name: "Mochi is ready!" }),
        ).toBeVisible({ timeout: 10_000 });
        await expect(onboardingFrame.locator("[data-pet-onboarding-done]")).toBeVisible();

        // 5. Verify saved pet state on the server (explicitly blank driver = "none").
        const saved = (await fetch(`${base}/api/plugins/@penguinharness/pet/state`, {
          headers: authHeaders,
        }).then((r) => r.json())) as {
          state?: {
            pet?: {
              name?: string;
              area?: string;
              talk?: string;
              onboarded?: boolean;
              figure?: { driver?: string };
            };
          };
        };
        expect(saved.state?.pet?.name).toBe("Mochi");
        expect(saved.state?.pet?.area).toBe("lower");
        expect(saved.state?.pet?.talk).toBe("chatty");
        expect(saved.state?.pet?.onboarded).toBe(true);
        expect(saved.state?.pet?.figure?.driver).toBe("none");

        // No figure is mounted when left blank.
        await expect(
          window.locator('[data-pet-stage][data-pet-figure-ready="true"]'),
        ).toHaveCount(0);

        await window.screenshot({ path: path.join(outDir, "pet-onboarding-completed.png") });
      } finally {
        await fetch(
          `${instance.base}/api/projects/${instance.project}/agents/default_agent/plugins/pet`,
          { method: "DELETE", headers: instance.authHeaders },
        ).catch(() => undefined);
        if (linkedName !== null) await removePlugin(instance, linkedName);
        await closeHarness(instance);
      }
    },
    180_000,
  );
});
