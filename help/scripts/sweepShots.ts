import { test, expect, type Page } from "@playwright/test";
import { LONG, shot, waitCompleted } from "./capture";
import { hideToasts, snippet, upload } from "./shots";

async function configureSweep(page: Page) {
  await page.getByTestId("tab-files").click();
  await page.getByTestId("file-row-in.sweep").hover();
  await page.getByTestId("set-input-in.sweep").click();
  await page.getByTestId("run-menu-toggle").click();
  await page.getByTestId("run-menu-sweep").click();
  const modal = page.getByTestId("new-run-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByTestId("var-row-T")).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, "new-run-modal", modal, { pad: 0 });

  await page.getByTestId("sweep-toggle-T").click();
  await page.getByTestId("var-from-T").fill("1");
  await page.getByTestId("var-to-T").fill("2");
  await page.getByTestId("var-steps-T").fill("3");
  await expect(page.getByTestId("run-summary")).toContainText("3 runs");
  await page.waitForTimeout(400);
  await shot(page, "new-run-sweep", modal, { pad: 0 });
}

async function captureSweepToast(page: Page) {
  // When run #002 finishes, Atomify opens run #003 and a toast reports
  // #002 (it's not the run on screen).
  await hideToasts(page, false);
  const toast = page
    .locator(".ant-notification-notice")
    .filter({ hasText: "Run #002" });
  await expect(toast).toBeVisible({ timeout: LONG });
  try {
    // Hovering pauses the toast's auto-close timer. (A synthetic event:
    // the next run's screen can briefly sit on top.)
    await toast.dispatchEvent("mouseover");
    // Wait for the slide-in to finish.
    await expect
      .poll(
        async () => {
          const box = await toast.boundingBox();
          return !!box && box.x > 0 && box.x + box.width <= 1440;
        },
        { timeout: 5000 },
      )
      .toBe(true);
    await page.waitForTimeout(500);
    await shot(page, "run-finished-toast", toast, { pad: 8 });
  } catch (error) {
    console.log("  ⚠️  toast shot failed:", (error as Error).message);
  }
  await hideToasts(page);
}

async function captureInputChooser(page: Page) {
  await upload(page, "in.sweep", snippet("in.sweep"));
  await page.getByTestId("run-menu-toggle").click();
  const menu = page.getByTestId("run-menu");
  await expect(menu).toBeVisible();
  await shot(page, "run-menu", [
    page.getByTestId("run-simulation"),
    page.getByTestId("run-menu-toggle"),
    menu,
  ]);
  await page.getByTestId("run-menu-choose-input").click();
  const chooser = page.getByRole("dialog");
  await expect(chooser).toBeVisible();
  await expect(chooser).toContainText("in.sweep");
  await shot(page, "script-chooser", chooser.first(), { pad: 0 });
  await page.keyboard.press("Escape");
  await expect(chooser).toBeHidden();
}

async function captureProjectMenu(page: Page) {
  await page.getByTestId("project-menu-toggle").click();
  const projectMenu = page.getByTestId("project-menu");
  await expect(projectMenu).toBeVisible();
  await shot(page, "project-menu", [
    page.getByTestId("project-menu-toggle"),
    projectMenu,
  ]);
  await page.getByTestId("project-menu-delete").click();
  const del = page.getByTestId("delete-project-modal");
  await expect(del).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, "delete-project-modal", del, { pad: 0 });
  await page.keyboard.press("Escape");
  await expect(del).toBeHidden();
}

async function captureQueuedRuns(page: Page) {
  await configureSweep(page);
  await page.getByTestId("start-runs").click();
  await expect(page.getByTestId("run-detail")).toBeVisible();
  // Faster sweep runs; the setting carries over to the next runs.
  await page.getByTestId("speed-slider").fill("10");
  await page.getByTestId("run-detail-back").click();
  const runs = page.getByTestId("runs-tab");
  await expect(runs).toBeVisible();
  await expect(page.getByTestId("run-progress-bar").first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.locator('[data-testid^="queued-run-"]')).toHaveCount(2);
  await page.waitForTimeout(1500);
  await shot(page, "runs-tab-sweep-live");

  await captureSweepToast(page);
  // The store opens each sweep run as it starts; wait for the last one.
  await expect(
    page.getByTestId("run-detail").getByText("runs/run-004"),
  ).toBeVisible({ timeout: LONG });
  await waitCompleted(page);
  await page.getByTestId("run-detail-back").click();
  await expect(runs).toBeVisible();
  await page.waitForTimeout(1000);
  await shot(page, "runs-tab");
}

export async function captureSweep(page: Page) {
  await test.step("run menu, script chooser and project menu", async () => {
    await captureInputChooser(page);
    await captureProjectMenu(page);
  });
  await test.step("sweep", () => captureQueuedRuns(page));
}
