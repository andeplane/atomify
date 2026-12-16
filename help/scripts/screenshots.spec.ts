/**
 * Captures every screenshot used by the Help site into
 * help/public/screenshots/*.webp. See playwright.config.ts for how to run.
 *
 * One serial walk through the app, in the order a new user would meet
 * things, so later shots can reuse earlier state (projects, runs). The
 * scripts it types are the ones the tutorials include (help/snippets), so
 * the pictures match the text.
 *
 * Set SHOTS=name1,name2 to only save those shots (the walk still runs).
 */

import { test, expect, type Page } from "@playwright/test";
import { gotoApp, waitForEngine } from "../../e2e/helpers";
import {
  routeMonaco,
  zoneWhereLocalHourIs,
  snippet,
  upload,
  settle,
} from "./shots";
import { shot, waitCompleted } from "./capture";
import { captureFirstProject } from "./projectShots";
import { captureSweep } from "./sweepShots";
import { captureVisualization } from "./viewportShots";

const TOUR_SEEN_KEY = "atomify.tour.seen.v1";

test.use({ timezoneId: zoneWhereLocalHourIs(10) });

async function newPage(
  browser: import("@playwright/test").Browser,
  options: import("@playwright/test").BrowserContextOptions = {},
): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
    serviceWorkers: "block",
    timezoneId: zoneWhereLocalHourIs(10),
    permissions: ["clipboard-read", "clipboard-write"],
    ...options,
  });
  await context.addInitScript((key) => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // ignore
    }
  }, TOUR_SEEN_KEY);
  const page = await context.newPage();
  await routeMonaco(page);
  return page;
}

async function captureSettings(page: Page) {
  await page.getByTestId("sidebar-settings").click();
  const dialog = page.getByTestId("settings-modal");
  await page.getByTestId("settings-tab-general").click();
  await page.waitForTimeout(400);
  await shot(page, "settings-general", dialog, { pad: 0 });
  await page.getByTestId("settings-tab-storage").click();
  await expect(page.getByTestId("storage-used")).not.toHaveText("…");
  await page.waitForTimeout(1500);
  await shot(page, "settings-storage", dialog, { pad: 0 });
  await page.keyboard.press("Escape");

  await page.getByTestId("sidebar-about").click();
  const about = page.getByTestId("about-modal");
  await page.waitForTimeout(400);
  await shot(page, "about", about, { pad: 0 });
  await page.keyboard.press("Escape");
}

async function captureReturningHome(page: Page) {
  await page.getByTestId("nav-home").click();
  await expect(page.getByTestId("continue-card")).toBeVisible();
  await page.waitForTimeout(2000);
  await shot(page, "home-returning");
  await shot(page, "sidebar", page.getByTestId("sidebar"), { pad: 0 });

  await page.getByTestId("theme-light").click();
  await page.waitForTimeout(1500);
  await shot(page, "home-light");
  await page.getByTestId("theme-dark").click();

  await page.getByTestId("sidebar-collapse").click();
  await page.waitForTimeout(800);
  await shot(page, "sidebar-collapsed", page.getByTestId("sidebar"), {
    pad: 0,
  });
  await page.getByTestId("sidebar-collapse").click();
}

async function captureFirstVisit(browser: import("@playwright/test").Browser) {
  await test.step("engine loading chip", async () => {
    const page = await newPage(browser);
    // Hold the engine module back so the loading chip stays up.
    await page.route(/lammps-atomify\.js/, async (route) => {
      await new Promise((r) => setTimeout(r, 20_000));
      await route.continue().catch(() => {});
    });
    await gotoApp(page);
    const chip = page.getByTestId("engine-loading-chip");
    await expect(chip).toBeVisible();
    await page.waitForTimeout(1500);
    await shot(
      page,
      "engine-loading",
      [
        chip,
        page.getByTestId("sidebar-help"),
        page.getByTestId("sidebar-settings"),
      ],
      { pad: 10, padTop: 2 },
    );
    await page.context().close();
  });

  await test.step("home for a new user", async () => {
    const page = await newPage(browser);
    await gotoApp(page);
    await waitForEngine(page);
    await expect(page.getByTestId("welcome-card")).toBeVisible();
    await page.waitForTimeout(1500); // example thumbnails
    await shot(page, "home-welcome");
    await page.context().close();
  });
}

async function captureFailedRun(page: Page) {
  await page.getByTestId("sidebar-project-lj-melt").click();
  await upload(page, "in.broken", snippet("in.broken"));
  await page.getByTestId("file-row-in.broken").hover();
  await page.getByTestId("run-file-in.broken").click();
  await expect(page.getByTestId("status-pill-failed")).toBeVisible({
    timeout: 120_000,
  });
  await page.getByTestId("run-console-toggle").click();
  await page.waitForTimeout(1000);
  await shot(page, "run-failed");
  await page.getByTestId("run-console-toggle").click();
}

async function captureDataViewer(page: Page) {
  await page.getByTestId("run-detail-back").click();
  const zeolite = await import("node:fs").then((fs) =>
    fs.readFileSync(
      new URL(
        "../../public/examples/silica/zeolite_zsm5/zeolite_zsm5.data",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await upload(page, "zeolite.data", zeolite);
  await page.getByTestId("file-row-zeolite.data").hover();
  await page.getByTestId("view-data-zeolite.data").click();
  const modal = page.getByTestId("view-data-modal");
  await expect(modal).toBeVisible();
  await page.getByRole("combobox", { name: "Units" }).selectOption("metal");
  await page.waitForTimeout(400);
  await shot(page, "view-data-modal", modal, { pad: 0 });
  await modal
    .getByRole("button", { name: "View structure", exact: true })
    .click();
  await waitCompleted(page, 600_000);
  await settle(page, 2500);
  await shot(page, "view-data-structure");
}

async function captureNotebook(page: Page) {
  await page.getByTestId("run-detail-back").click();
  await page.getByTestId("tab-notebook").click();
  const frame = page.frameLocator('[data-testid="notebook-iframe"]');
  try {
    await expect(frame.locator(".jp-Notebook").first()).toBeVisible({
      timeout: 240_000,
    });
    // Wait for the kernel to be idle, then run all cells.
    await page.waitForTimeout(8000);
    await frame.locator(".jp-Notebook").first().click();
    await page.keyboard.press("Escape");
    await frame.getByText("Run", { exact: true }).first().click();
    await frame.getByText("Run All Cells", { exact: true }).first().click();
    await page.waitForTimeout(90_000);
    await shot(page, "notebook");
  } catch (error) {
    console.log("  ⚠️  notebook shot failed:", (error as Error).message);
  }
}

test("capture Help screenshots", async ({ browser }) => {
  test.setTimeout(3 * 3_600_000);

  await captureFirstVisit(browser);

  // Reuse the same project library for every remaining step. The later
  // data viewer and failed-run examples return to the LJ melt project.
  const page = await newPage(browser);
  page.on("pageerror", (error) => console.log("pageerror:", error.message));

  await captureFirstProject(page);
  await captureSweep(page);
  await captureVisualization(page);
  await test.step("failed run", () => captureFailedRun(page));
  await test.step("view a data file", () => captureDataViewer(page));
  await test.step("notebook", () => captureNotebook(page));
  await test.step("settings, about, home, theme, sidebar", async () => {
    await captureSettings(page);
    await captureReturningHome(page);
  });
});
