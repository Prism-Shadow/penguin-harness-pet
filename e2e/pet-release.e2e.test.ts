/**
 * End-to-end release compatibility test: downloads and boots the latest published
 * `Prism-Shadow/penguin-harness` GitHub Release in an isolated temp `PENGUIN_HOME`, installs
 * all three pet plugins (either published GitHub Release tarballs via `PENGUIN_PET_RELEASE_TAG`
 * or the local built `plugins/*` directories), and drives a real Chromium browser through
 * onboarding, Coopanion WebGL rendering, multi-pet persistence, and Danger Zone cleanup.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser } from "playwright-core";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HARNESS_REPO = "Prism-Shadow/penguin-harness";
const PET_REPO = "Prism-Shadow/penguin-harness-pet";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("failed to allocate free port")));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

function extractArchive(archive: string, destDir: string): void {
  if (process.platform === "win32") {
    const winTar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
    execFileSync(winTar, ["-xf", archive, "-C", destDir], { stdio: "inherit" });
    return;
  }
  execFileSync("tar", ["-xf", archive, "-C", destDir], { stdio: "inherit" });
}

function releaseAssetName(): string {
  if (process.platform === "win32") return "penguin-win32-x64.zip";
  if (process.platform === "darwin") {
    return process.arch === "arm64" ? "penguin-darwin-arm64.tar.gz" : "penguin-darwin-x64.tar.gz";
  }
  return process.arch === "arm64" ? "penguin-linux-arm64.tar.gz" : "penguin-linux-x64.tar.gz";
}

async function resolveLatestHarnessTag(): Promise<string> {
  if (process.env.PENGUIN_RELEASE_TAG?.trim()) {
    return process.env.PENGUIN_RELEASE_TAG.trim();
  }
  // Use the web redirect instead of api.github.com to avoid unauthenticated API rate limits.
  const res = await fetch(`https://github.com/${HARNESS_REPO}/releases/latest`, {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  const location = res.headers.get("location") ?? "";
  const match = location.match(/\/releases\/tag\/([^/?#]+)$/);
  if (!match?.[1]) {
    throw new Error(`Failed to resolve latest ${HARNESS_REPO} release (${res.status} ${location})`);
  }
  return decodeURIComponent(match[1]);
}

async function ensurePublishedHarness(tag: string): Promise<{
  penguinDir: string;
  nodeBin: string;
  cliEntry: string;
  webDist: string;
}> {
  const cacheDir = path.join(os.tmpdir(), "penguin-release-e2e", tag);
  const payloadDir = path.join(cacheDir, "payload");
  const penguinDir = path.join(payloadDir, "penguin");
  const nodeBin =
    process.platform === "win32"
      ? path.join(penguinDir, "node", "node.exe")
      : path.join(penguinDir, "node", "bin", "node");
  const cliEntry = path.join(penguinDir, "lib", "dist", "penguin.js");
  const webDist = path.join(penguinDir, "web");

  if (!existsSync(cliEntry)) {
    await mkdir(cacheDir, { recursive: true });
    const assetName = releaseAssetName();
    const archivePath = path.join(cacheDir, assetName);
    if (!existsSync(archivePath)) {
      const url = `https://github.com/${HARNESS_REPO}/releases/download/${encodeURIComponent(tag)}/${assetName}`;
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(300_000) });
      if (!res.ok) throw new Error(`Failed to download ${url} (${res.status})`);
      await writeFile(archivePath, Buffer.from(await res.arrayBuffer()));
    }
    const appDir = path.join(cacheDir, "app");
    if (!existsSync(appDir)) {
      await mkdir(appDir, { recursive: true });
      extractArchive(archivePath, appDir);
    }
    const innerPayload = existsSync(path.join(appDir, "payload.zip"))
      ? path.join(appDir, "payload.zip")
      : path.join(appDir, "payload.tar.gz");
    await mkdir(payloadDir, { recursive: true });
    extractArchive(innerPayload, payloadDir);
  }

  return {
    penguinDir,
    nodeBin: existsSync(nodeBin) ? nodeBin : process.execPath,
    cliEntry,
    webDist,
  };
}

async function launchBrowser(): Promise<Browser> {
  const headless = process.env.PENGUIN_E2E_HEADFUL !== "1";
  const args = ["--use-gl=angle", "--enable-webgl"];
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      headless,
      args,
    });
  }
  for (const channel of ["chrome", "msedge"] as const) {
    try {
      return await chromium.launch({ channel, headless, args });
    } catch {
      // Try next system browser channel.
    }
  }
  return chromium.launch({ headless, args });
}

async function signIn(
  base: string,
  password: string,
  proc: ChildProcess,
  timeoutMs = 60_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Published penguin server exited early with code ${proc.exitCode}`);
    }
    const response = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "admin", password }),
    }).catch(() => null);
    if (response?.ok) {
      const cookie = response.headers.get("set-cookie");
      if (cookie) return cookie;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `Published penguin server did not accept the isolated test login within ${timeoutMs}ms`,
  );
}

async function waitForPluginActive(
  base: string,
  projectId: string,
  authHeaders: Record<string, string>,
  name: string,
  timeoutMs = 60_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastState = "absent";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(
        `${base}/api/projects/${encodeURIComponent(projectId)}/plugins/installed`,
        {
          headers: authHeaders,
          signal: AbortSignal.timeout(5_000),
        },
      );
      if (res.ok) {
        const body = (await res.json()) as {
          plugins?: Array<{ specifier?: string; active?: boolean; error?: string }>;
        };
        const row = (body.plugins ?? []).find((p) => p.specifier === name);
        if (row?.active === true) return;
        if (row?.error) throw new Error(`Plugin ${name} failed to activate: ${row.error}`);
        lastState = row ? `active=${String(row.active)}` : "absent";
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Plugin ")) throw err;
      // Server momentarily resets connections while HMR swaps in the newly installed plugin.
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Plugin ${name} did not become active within ${timeoutMs}ms (${lastState})`);
}

describe("pet e2e against latest published PenguinHarness release", () => {
  it("loads and runs all three pet plugins on the latest published PenguinHarness release", async () => {
    const harnessTag = await resolveLatestHarnessTag();
    const { nodeBin, cliEntry, webDist } = await ensurePublishedHarness(harnessTag);
    const penguinHome = await mkdtemp(path.join(os.tmpdir(), "penguin-pet-release-home-"));
    const port = await freePort();
    // PenguinHarness serves the app API on `localhost` and isolates `127.0.0.1` as the preview host.
    const base = `http://localhost:${port}`;

    const password = crypto.randomUUID();
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PENGUIN_SEED_ADMIN_PASSWORD: password,
      PENGUIN_HOME: penguinHome,
      PENGUIN_PET_MODELS_DIR: path.join(penguinHome, "pet-models"),
      PENGUIN_WEB_DIST: webDist,
      NODE_USE_ENV_PROXY: "1",
    };

    const serverLogs: string[] = [];
    const server = spawn(
      nodeBin,
      [cliEntry, "server", "--host", "127.0.0.1", "--port", String(port)],
      {
        env,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    server.stdout?.on("data", (d: Buffer) => serverLogs.push(d.toString("utf8")));
    server.stderr?.on("data", (d: Buffer) => serverLogs.push(d.toString("utf8")));

    let browser: Browser | null = null;
    try {
      const rawCookie = await signIn(base, password, server);
      const cookiePair = rawCookie.split(";")[0]!;
      const [cookieName, cookieValue] = cookiePair.split("=");
      const authHeaders = { cookie: cookiePair };

      const prefsRes = await fetch(`${base}/api/me/prefs`, {
        method: "PUT",
        headers: { ...authHeaders, "content-type": "application/json" },
        body: JSON.stringify({ lang: "en" }),
      });
      expect(prefsRes.ok).toBe(true);

      const projectsBody = (await (
        await fetch(`${base}/api/projects`, { headers: authHeaders })
      ).json()) as { projects?: Array<{ projectId: string }> };
      let projectId = projectsBody.projects?.[0]?.projectId;
      if (!projectId) {
        projectId = "pet-release-e2e";
        const created = await fetch(`${base}/api/projects`, {
          method: "POST",
          headers: { ...authHeaders, "content-type": "application/json" },
          body: JSON.stringify({ projectId }),
        });
        expect(created.ok).toBe(true);
      }

      // 1. Install all three pet plugins (published release tarballs when PENGUIN_PET_RELEASE_TAG
      //    is set, otherwise local built plugin packages via the published CLI's real installer).
      const petTag = process.env.PENGUIN_PET_RELEASE_TAG?.trim();
      const petVersion = petTag ? petTag.replace(/^v/, "") : "";
      const targets = [
        {
          name: "@penguinharness/pet",
          dir: path.join(REPO_ROOT, "plugins", "pet"),
          tarball: `penguinharness-pet-${petVersion}.tgz`,
        },
        {
          name: "@penguinharness/pet-live2d-coopanion",
          dir: path.join(REPO_ROOT, "plugins", "pet-live2d-coopanion"),
          tarball: `penguinharness-pet-live2d-coopanion-${petVersion}.tgz`,
        },
        {
          name: "@penguinharness/pet-live2d-cubism",
          dir: path.join(REPO_ROOT, "plugins", "pet-live2d-cubism"),
          tarball: `penguinharness-pet-live2d-cubism-${petVersion}.tgz`,
        },
      ];

      for (const target of targets) {
        const specifier = petTag
          ? `https://github.com/${PET_REPO}/releases/download/${encodeURIComponent(petTag)}/${target.tarball}`
          : target.dir;
        execFileSync(
          nodeBin,
          [
            cliEntry,
            "plugin",
            "install",
            specifier,
            "--project-id",
            projectId,
            "--server",
            base,
            ...(petTag ? [] : ["--overwrite"]),
          ],
          { env, stdio: "inherit", timeout: 120_000 },
        );
        await waitForPluginActive(base, projectId, authHeaders, target.name);
      }

      const vendorRes = await fetch(
        `${base}/api/plugins/@penguinharness/pet-live2d-cubism/vendor/live2dcubismcore.js`,
        { headers: authHeaders },
      );
      expect(vendorRes.status).toBe(200);

      // 2. Drive real Chromium browser against the published PenguinHarness server.
      browser = await launchBrowser();
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await context.addCookies([{ name: cookieName!, value: cookieValue!, url: base }]);
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      // Exercise the downloadable model explicitly even with offline setup available.
      await page.goto(`${base}/pet`, { waitUntil: "domcontentloaded" });
      await page
        .locator("[data-pet-onboarding-native]")
        .waitFor({ state: "visible", timeout: 30_000 });
      if (!petTag || (await page.locator("[data-pet-appearances]").count())) {
        await page.getByRole("option", { name: /Sakana/ }).click();
      }
      await page.getByPlaceholder("Pet name").fill("Sakana");
      await page.getByRole("button", { name: /Complete setup|Download & create/ }).click();

      await page
        .locator('[data-pet-tab="overview"]')
        .waitFor({ state: "visible", timeout: 90_000 });
      await page
        .locator('[data-pet-stage][data-pet-figure-ready="true"]')
        .first()
        .waitFor({ state: "visible", timeout: 60_000 });
      const canvasSize = await page
        .locator('[data-pet-driver-mount="@penguinharness/pet-live2d-coopanion"] canvas')
        .first()
        .evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
      expect(canvasSize.w).toBeGreaterThan(0);
      expect(canvasSize.h).toBeGreaterThan(0);

      if (!petTag) {
        expect(await page.locator("[data-pet-usage-heatmap]").count()).toBe(0);
        await page.getByRole("tab", { name: "Usage", exact: true }).click();
        await page.locator("[data-pet-usage-heatmap]").waitFor({ state: "visible" });
        await page.getByRole("tab", { name: "Overview", exact: true }).click();

        // Exercise the actual host stylesheet. Its pop-in animation fills transform
        // even after the animation ends, so checking inline styles misses regressions.
        await page.locator("[data-pet-chat]").click();
        const composer = page.locator("[data-pet-chat-box]");
        await composer.locator("input").fill("Unsent draft");
        const anchored = await composer.evaluate(async (form) => {
          await Promise.all(form.getAnimations().map((a) => a.finished));
          const hit = form.parentElement!.querySelector("[data-pet-hit]")!.getBoundingClientRect();
          const box = form.getBoundingClientRect();
          const center = hit.x + hit.width / 2;
          return box.bottom <= hit.top && box.left <= center && center <= box.right;
        });
        expect(anchored).toBe(true);
        const quick = composer.locator("[data-pet-quick-care]");
        await quick.locator("[data-pet-quick-checkin]").click();
        await quick.getByText("Checked in", { exact: true }).waitFor();
        await page.locator("[data-pet-checkin]").filter({ hasText: "Checked in" }).waitFor();
        await quick.locator("[data-pet-quick-feed]").click();
        await quick.getByText("100%", { exact: true }).waitFor();
        expect(await composer.locator("input").inputValue()).toBe("Unsent draft");
        await composer.locator("input").press("Escape");
        await composer.waitFor({ state: "detached" });
      }

      // 3. Create Pet #2 (Mochi), rename to Mochi2, feed, reload, verify canonical state.
      await page.locator("[data-pet-new-btn]").click();
      await page.locator("[data-pet-creator]").waitFor({ state: "visible", timeout: 20_000 });
      await page.getByPlaceholder("Pet name").fill("Mochi");
      await page.getByRole("button", { name: "Create pet" }).click();

      await page.locator("[data-pet-roster]").waitFor({ state: "visible", timeout: 60_000 });
      await page.locator("[data-pet-actor]").nth(1).waitFor({ state: "attached", timeout: 10_000 });
      expect(await page.locator("[data-pet-actor]").count()).toBe(2);

      if (!petTag) {
        const roster = page.locator("[data-pet-list]");
        const sidebar = await roster.boundingBox();
        const detail = await page.locator('[data-pet-tab="overview"]').boundingBox();
        expect(sidebar!.x + sidebar!.width).toBeLessThan(detail!.x);
        for (const name of ["Sakana", "Mochi"]) {
          const row = roster.locator("[data-pet-switch]").filter({ hasText: name });
          await row.click();
          await page
            .getByRole("heading", { name: new RegExp(name) })
            .first()
            .waitFor({ state: "visible" });
          expect(await row.getAttribute("aria-pressed")).toBe("true");
        }
      }
      await page.getByRole("tab", { name: "Settings" }).click();
      const identity = page.locator("[data-pet-identity-card]");
      await identity.waitFor({ state: "visible", timeout: 15_000 });
      await identity.locator("input").first().fill("Mochi2");
      await identity.getByRole("button", { name: "Save" }).click();

      await page.getByRole("tab", { name: "Overview" }).click();
      await page.getByRole("button", { name: "Feed +20" }).click();
      await page.locator("text=2 portions").waitFor({ state: "visible", timeout: 10_000 });

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("[data-pet-roster]").waitFor({ state: "visible", timeout: 30_000 });
      const stateAfterReload = (await (
        await fetch(`${base}/api/plugins/@penguinharness/pet/state`, { headers: authHeaders })
      ).json()) as {
        state: {
          shared?: { food?: number };
          pets?: Record<string, { name?: string }>;
          pet?: unknown;
        };
      };
      expect(stateAfterReload.state.pet).toBeUndefined();
      expect(
        Object.values(stateAfterReload.state.pets ?? {})
          .map((p) => p.name)
          .sort(),
      ).toEqual(["Mochi2", "Sakana"]);
      expect(stateAfterReload.state.shared?.food).toBe(2);
      if (!petTag) {
        expect(stateAfterReload.state.shared).toMatchObject({ checkin: { streak: 1, xp: 10 } });
        expect(await page.locator("[data-pet-checkin]").isDisabled()).toBe(true);
      }

      // 4. Observe every cleanup POST, including duplicates that outlive the first response.
      const stateUrl = `${base}/api/plugins/@penguinharness/pet/state`;
      const cleanupUrl = `${stateUrl}/cleanup`;
      const pets = Object.entries(stateAfterReload.state.pets!);
      const [mochiId] = pets.find(([, pet]) => pet.name === "Mochi2")!;
      const [sakanaId] = pets.find(([, pet]) => pet.name === "Sakana")!;
      const petStateOnly = {
        chatSession: false,
        petState: true,
        sharedState: false,
        driverConfigs: false,
        downloadedModels: false,
      };
      const scopedDelete = { ...petStateOnly, petId: mochiId };
      const cleanupRequests: unknown[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && request.url() === cleanupUrl) {
          cleanupRequests.push(request.postDataJSON());
        }
      });

      const readState = async () => {
        const response = await page.request.get(stateUrl);
        expect(response.status()).toBe(200);
        const { state } = (await response.json()) as typeof stateAfterReload;
        return state;
      };
      const dialog = page.getByRole("dialog");
      const confirm = dialog.getByRole("button", { name: /^(Clean|Delete pet)$/ });
      const openCleanup = async (name: string | RegExp) => {
        await page.getByRole("tab", { name: "Shared & Data" }).click();
        const zone = page.locator("[data-pet-danger-zone]");
        await zone.getByRole("checkbox", { name }).click();
        await zone.locator("[data-pet-danger-clean]").click();
        await confirm.waitFor({ state: "visible" });
      };
      const confirmCleanup = async () => {
        const [response] = await Promise.all([
          page.waitForResponse(
            (res) => res.url() === cleanupUrl && res.request().method() === "POST",
          ),
          confirm.click(),
        ]);
        expect(response.status()).toBe(200);
        await dialog.waitFor({ state: "hidden" });
      };

      const deleteMochi = "Delete pet (Mochi2)";
      if (!petTag) {
        // Hold the response across both clicks. This 502 never reaches the server.
        await openCleanup(deleteMochi);
        const title = dialog.locator("[data-pet-cleanup-title]");
        await title.waitFor({ state: "visible" });
        expect(await title.textContent()).toBe("Delete Mochi2?");
        expect(cleanupRequests).toHaveLength(0);
        let release!: () => void;
        const pending = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.route(cleanupUrl, async (route) => {
          await pending;
          await route.fulfill({ status: 502, contentType: "text/plain", body: "Bad Gateway" });
        });
        try {
          await confirm.dblclick();
          expect(await confirm.isDisabled()).toBe(true);
        } finally {
          release();
        }
        await dialog.getByText(/confirm the cleanup/).waitFor({ state: "visible" });
        expect(await page.getByText("Cleaned 1 item(s)", { exact: true }).count()).toBe(0);
        expect(Object.keys((await readState()).pets!).sort()).toEqual([mochiId, sakanaId].sort());
        await page.unroute(cleanupUrl);
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.locator("[data-pet-roster]").waitFor({ state: "visible" });
        expect(cleanupRequests).toEqual([scopedDelete]);
        cleanupRequests.length = 0;
      }

      await openCleanup(deleteMochi);
      expect(cleanupRequests).toHaveLength(0);
      await confirmCleanup();
      await page.locator("[data-pet-roster]").waitFor({ state: "hidden", timeout: 15_000 });
      const actors = page.locator("[data-pet-actor]");
      await actors.nth(1).waitFor({ state: "detached", timeout: 10_000 });
      // Check the next browser read before navigation discards the current stage.
      const refresh = await page.waitForResponse(
        (res) => res.url() === stateUrl && res.request().method() === "GET",
      );
      expect(refresh.status()).toBe(200);
      const refreshed = (await refresh.json()) as typeof stateAfterReload;
      expect(Object.keys(refreshed.state.pets!)).toEqual([sakanaId]);
      expect(await actors.count()).toBe(1);
      expect(await actors.first().getAttribute("data-pet-actor")).toBe(sakanaId);

      await page.reload({ waitUntil: "domcontentloaded" });
      await actors.first().waitFor({ state: "attached" });
      expect(await actors.count()).toBe(1);
      expect(await actors.first().getAttribute("data-pet-actor")).toBe(sakanaId);
      const remaining = await readState();
      expect(Object.keys(remaining.pets!)).toEqual([sakanaId]);
      expect(remaining.pets![sakanaId]?.name).toBe("Sakana");
      expect(remaining).toMatchObject({ activePetId: sakanaId, shared: { food: 2 } });
      expect(cleanupRequests).toEqual([scopedDelete]);

      await openCleanup(/Reset current pet|Delete pet \(Sakana\)/);
      expect(cleanupRequests).toHaveLength(1);
      if (petTag) {
        await confirmCleanup();
      } else {
        // The server commits the last deletion, but its response is lost at a gateway.
        await page.route(cleanupUrl, async (route) => {
          const response = await route.fetch();
          expect(response.status()).toBe(200);
          await route.fulfill({ status: 502, body: "Bad Gateway" });
        });
        await confirm.click();
        await page.getByText("Deleted Sakana", { exact: true }).waitFor({ state: "visible" });
        await page.unroute(cleanupUrl);
      }
      const onboarding = page.locator("[data-pet-onboarding-native]");
      await onboarding.waitFor({ state: "visible", timeout: 15_000 });
      await actors.first().waitFor({ state: "detached", timeout: 10_000 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await onboarding.waitFor({ state: "visible" });
      expect(await actors.count()).toBe(0);
      const reset = await readState();
      expect(reset.pets ?? {}).toEqual({});
      expect(reset).not.toHaveProperty("activePetId");
      expect(cleanupRequests).toEqual([
        scopedDelete,
        petTag && !("petId" in (cleanupRequests[1] as object))
          ? petStateOnly
          : { ...petStateOnly, petId: sakanaId },
      ]);

      expect(pageErrors).toEqual([]);
    } catch (err) {
      if (serverLogs.length > 0) {
        console.error("[pet-release-e2e] server logs:\n" + serverLogs.join("").slice(-3000));
      }
      throw err;
    } finally {
      await browser?.close().catch(() => undefined);
      if (server.exitCode === null) {
        server.kill();
        await new Promise((r) => setTimeout(r, 500));
      }
      await rm(penguinHome, { recursive: true, force: true }).catch(() => undefined);
    }
  }, 480_000);
});
