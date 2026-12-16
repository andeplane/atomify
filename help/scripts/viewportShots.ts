import { test, expect, type Page, type Locator } from "@playwright/test";
import { shot } from "./capture";
import {
  focusViewport,
  pauseAtStep,
  setPaused,
  settle,
  snippet,
  upload,
} from "./shots";

async function captureAtomSelection(page: Page) {
  const canvas = page.getByTestId("run-viewport").locator("canvas").first();
  const box = (await canvas.boundingBox())!;
  const selected = (n: number) =>
    page.getByText(new RegExp(`Selected Atoms \\(${n}\\)`));
  const scan = async (n: number, shift: boolean) => {
    for (let i = 0; i < 81; i++) {
      const x = box.x + box.width * (0.35 + 0.3 * ((i % 9) / 8));
      const y = box.y + box.height * (0.35 + 0.3 * (Math.floor(i / 9) / 8));
      // mouse.click has no modifiers option; hold Shift on the keyboard.
      if (shift) await page.keyboard.down("Shift");
      await page.mouse.click(x, y);
      if (shift) await page.keyboard.up("Shift");
      await page.waitForTimeout(150);
      if (await selected(n).isVisible()) return true;
    }
    return false;
  };
  if ((await scan(1, false)) && (await scan(2, true))) {
    await page.waitForTimeout(800);
    await shot(page, "selection", page.getByTestId("run-viewport"), {
      pad: 0,
    });
  } else {
    console.log("  ⚠️  could not select two atoms; skipping selection shot");
  }
  await focusViewport(page);
  await page.keyboard.press("Escape");
}

async function captureGroupColors(page: Page, settings: Locator) {
  await page.getByTestId("color-atoms").click();
  await expect(settings).toBeVisible();
  await settings.locator(".ant-select").first().click();
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText("ball", { exact: true })
    .click();
  await page.getByRole("button", { name: "Close", exact: true }).last().click();
  await settle(page, 2500);
  await shot(page, "color-by-group", page.getByTestId("run-viewport"), {
    pad: 0,
  });
}

async function captureEnergyColors(page: Page, settings: Locator) {
  await page.getByTestId("color-atoms").click();
  await expect(settings).toBeVisible();
  await settings.locator(".ant-select").first().click();
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText("ke", { exact: true })
    .click();
  await settings.locator(".ant-select").nth(1).click();
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText("Viridis", { exact: true })
    .click();
  await settings.getByText("Use custom range").click();
  const numbers = settings.getByRole("spinbutton");
  await numbers.nth(0).fill("0");
  await numbers.nth(0).press("Tab");
  await numbers.nth(1).fill("3");
  await numbers.nth(1).press("Tab");
  await page.waitForTimeout(800);
  await shot(page, "color-settings", settings, { pad: 0 });
  await page.getByRole("button", { name: "Close", exact: true }).last().click();
  await settle(page, 2500);
  await shot(page, "colored-by-ke", page.getByTestId("run-viewport"), {
    pad: 0,
  });
}

async function captureNanoball(page: Page) {
  await page.getByTestId("sidebar-new-project").click();
  await page.getByTestId("project-name-input").fill("Nanoball");
  await page.locator('[data-testid^="color-"]').nth(4).click();
  await page.getByTestId("create-project").click();
  await expect(page.getByTestId("project-title")).toHaveText("Nanoball");
  await upload(page, "in.ball", snippet("in.ball"));
  await page.getByTestId("run-simulation").click();
  await expect(page.getByTestId("run-detail")).toBeVisible();
  await page.getByTestId("speed-slider").fill("10");
  await pauseAtStep(page, 3000);
  await settle(page, 2500);
  await shot(page, "run-detail-live");
  await shot(page, "side-panel-live", page.getByTestId("run-side-panel"), {
    pad: 0,
  });
  const analysis = page.getByTestId("run-analysis-section");
  await analysis.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await shot(page, "analysis-panel", analysis, { pad: 8 });
}

async function captureColorModes(page: Page) {
  const settings = page.getByRole("dialog", {
    name: "Particle color settings",
  });
  await captureGroupColors(page, settings);
  await captureEnergyColors(page, settings);
  // Back to type colors for the next shots.
  await page.getByTestId("color-atoms").click();
  await settings.locator(".ant-select").first().click();
  await page
    .locator(".ant-select-dropdown:visible")
    .getByText("Particle type", { exact: true })
    .click();
  await page.getByRole("button", { name: "Close", exact: true }).last().click();
}

async function captureSlice(page: Page) {
  await page.getByTestId("slice-atoms").click();
  await page.getByTestId("slice-toggle").click();
  await page.getByTestId("slice-axis-z").click();
  await settle(page, 2500);
  await shot(
    page,
    "slice",
    [page.getByTestId("run-viewport"), page.getByTestId("slice-popover")],
    { pad: 0 },
  );
  await page.getByTestId("slice-toggle").click();
  await page.keyboard.press("Escape");
  await page.getByTestId("slice-atoms").click({ trial: true });
}

async function setImagesPerAxis(page: Page, count: "1" | "2") {
  for (const axis of ["x", "y", "z"]) {
    await page.getByLabel(`Images along ${axis}`).fill(count);
    await page.getByLabel(`Images along ${axis}`).press("Tab");
  }
}

async function capturePeriodicImages(page: Page) {
  await page.getByTestId("periodic-images").click();
  await setImagesPerAxis(page, "2");
  await settle(page, 3000);
  await shot(
    page,
    "periodic-images",
    [
      page.getByTestId("run-viewport"),
      page.getByTestId("periodic-images-menu"),
    ],
    { pad: 0 },
  );
  await setImagesPerAxis(page, "1");
  await page.keyboard.press("Escape");
  await page.mouse.click(720, 20);
  await settle(page);
}

async function capturePanMode(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press("p");
  await expect(page.getByTestId("pan-mode-indicator")).toBeVisible();
  await shot(page, "pan-mode", page.getByTestId("run-viewport"), { pad: 0 });
  await page.keyboard.press("p");
}

async function toggleOrthoAndScale(page: Page) {
  await page.getByTestId("sidebar-settings").click();
  await page.getByTestId("settings-tab-rendering").click();
  await page.getByTestId("render-orthographic").click();
  await page.getByTestId("render-showScaleBar").click();
}

async function captureRenderingSettings(page: Page) {
  await toggleOrthoAndScale(page);
  const dialog = page.getByTestId("settings-modal");
  await page.waitForTimeout(500);
  await shot(page, "settings-rendering", dialog, { pad: 0 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await settle(page, 2500);
  await shot(page, "ortho-scale-bar", page.getByTestId("run-viewport"), {
    pad: 0,
  });
  await toggleOrthoAndScale(page);
  await page.keyboard.press("Escape");
}

async function finishNanoball(page: Page) {
  await page.getByTestId("viewport-fullscreen").click();
  await settle(page, 2500);
  await shot(page, "fullscreen");
  await page.getByTestId("viewport-fullscreen").click();
  await expect(page.getByTestId("viewport-stop")).toBeHidden();
  await page.waitForTimeout(800);
  await setPaused(page, false);
  await page.getByTestId("stop-run").click();
  await expect(
    page.locator('[data-testid^="status-pill-"]').first(),
  ).not.toHaveAttribute("data-testid", "status-pill-running", {
    timeout: 300_000,
  });
}

export async function captureVisualization(page: Page) {
  await test.step("Nanoball: live visualization", () => captureNanoball(page));
  await test.step("select atoms", () => captureAtomSelection(page));
  await test.step("color atoms", () => captureColorModes(page));
  await test.step("slice and periodic images", async () => {
    await captureSlice(page);
    await capturePeriodicImages(page);
  });
  await test.step("pan mode", () => capturePanMode(page));
  await test.step("rendering settings", () => captureRenderingSettings(page));
  await test.step("full screen, then stop", () => finishNanoball(page));
}
