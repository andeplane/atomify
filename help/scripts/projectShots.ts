import { test, expect, type Page } from "@playwright/test";
import { waitForEngine } from "../../e2e/helpers";
import { LONG, shot, waitCompleted } from "./capture";
import {
  hideToasts,
  pauseAtStep,
  settle,
  setPaused,
  snippet,
  upload,
  withStore,
} from "./shots";

async function captureExampleLibrary(page: Page) {
  await page.goto("/atomify/?screen=examples");
  await expect(page.getByTestId("examples-screen")).toBeVisible();
  await page.waitForFunction(() =>
    Array.from(document.images).every((img) => img.complete),
  );
  await page.waitForTimeout(1000);
  await shot(page, "example-library");
  await waitForEngine(page);
}

async function captureRunAnalysis(page: Page) {
  await page.getByTestId("run-console-toggle").click();
  await page.waitForTimeout(800);
  await shot(page, "run-console", page.getByTestId("run-console"), {
    pad: 0,
  });
  await page.getByTestId("run-console-toggle").click();

  await page.getByTestId("analysis-entry-thermo_temp").click();
  const figure = page.getByTestId("analysis-figure");
  await expect(figure).toBeVisible();
  await page.waitForTimeout(2000);
  await shot(page, "analysis-figure-temp", figure, { pad: 0 });
  await page.keyboard.press("Escape");
  await expect(figure).toBeHidden();
}

async function captureQuickRun(page: Page) {
  await hideToasts(page);
  // The example's 1,000 steps finish in a few seconds headless, too fast
  // to catch mid-run; give the quick run more steps.
  await page.route(/2D-lj-fluid\.in$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/^run 1000$/m, "run 20000");
    await route.fulfill({ response, body });
  });
  await page.getByTestId("library-quick-2D-lj-fluid").click();
  await expect(page.getByTestId("run-detail")).toBeVisible();
  await expect(page.getByTestId("run-side-panel")).toContainText("Dynamics", {
    timeout: LONG,
  });
  await pauseAtStep(page, 300);
  await settle(page);
  await shot(page, "quick-run-live");

  await captureRunAnalysis(page);

  await setPaused(page, false);
  await waitCompleted(page);
  await settle(page);
  await shot(page, "quick-run-completed");
}

async function createMeltProject(page: Page) {
  await page.getByTestId("save-as-project").click();
  await expect(page.getByTestId("project-title")).toHaveText(
    "2D Lennard Jones fluid",
    { timeout: 60_000 },
  );

  await page.getByTestId("sidebar-new-project").click();
  const modal = page.getByTestId("new-project-modal");
  await expect(modal).toBeVisible();
  await page.getByTestId("project-name-input").fill("LJ melt");
  await page.locator('[data-testid^="color-"]').first().click();
  await page.waitForTimeout(400);
  await shot(page, "new-project-blank", modal, { pad: 0 });

  await page.getByTestId("source-example").click();
  await page.getByTestId("np-example-search").fill("diffusion");
  await page.waitForTimeout(1000);
  await shot(page, "new-project-example", modal, { pad: 0 });

  await page.getByTestId("source-blank").click();
  await page.getByTestId("create-project").click();
  await expect(page.getByTestId("project-title")).toHaveText("LJ melt");
}

async function captureMeltRun(page: Page) {
  const melt = snippet("in.melt").replace(
    "#/atom 1 0.6 #3F6EFF",
    "#/camera position 21.6 17.1 26.9\n#/camera target 4.9 4.9 4.9\n#/atom 1 0.6 #3F6EFF",
  );
  await upload(page, "in.melt", melt);
  await page.getByTestId("run-simulation").click();
  await expect(page.getByTestId("run-detail")).toBeVisible();
  await waitCompleted(page);
  await settle(page);
  await shot(page, "run-detail-completed");

  await page.getByTestId("continue-run").click();
  const modal = page.getByTestId("continue-run-modal");
  await expect(modal).toBeVisible();
  await shot(page, "continue-modal", modal, { pad: 0 });
  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
}

async function captureFiles(page: Page) {
  await upload(page, "data.lmp", snippet("two-atoms.data"));
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  await shot(page, "files-tab");

  await page.getByTestId("file-row-in.melt").hover();
  await page.getByTestId("file-menu-in.melt").click();
  const popover = page.getByTestId("file-menu-popover-in.melt");
  await expect(popover).toBeVisible();
  await shot(page, "file-row-menu", [
    page.getByTestId("file-row-in.melt"),
    popover,
  ]);
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 895);

  await page.getByTestId("new-file-button").click();
  await page.getByTestId("prompt-input").fill("in.equilibrate");
  const prompt = page.getByTestId("prompt-modal");
  await shot(page, "new-file-prompt", prompt, { pad: 0 });
  await page.keyboard.press("Escape");
  await expect(prompt).toBeHidden();
}

async function captureEditor(page: Page) {
  await page.getByTestId("edit-file-in.melt").click();
  await expect(page.getByTestId("editor-screen")).toBeVisible();
  await expect(page.locator(".monaco-editor .view-lines")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId("editor-save-state")).toContainText("Saved");
  await page.waitForTimeout(1000);
  await shot(page, "editor");

  await withStore(
    page,
    `store.getActions().projects.setScreen({ name: "project", dirName: "lj-melt", tab: "files", filePath: "runs/run-001/in.melt" })`,
  );
  await expect(page.getByTestId("editor-snapshot-banner")).toBeVisible();
  await expect(page.locator(".monaco-editor .view-lines")).toBeVisible();
  await page.waitForTimeout(1000);
  await shot(page, "editor-snapshot", page.getByTestId("editor-screen"), {
    pad: 0,
    maxHeight: 330,
  });
  await page.getByTestId("editor-back").click();
}

export async function captureFirstProject(page: Page) {
  await test.step("example library", () => captureExampleLibrary(page));
  await test.step("quick run of the 2D LJ fluid", () => captureQuickRun(page));
  await test.step("save as project, then new project dialog", () =>
    createMeltProject(page));
  await test.step("first run of in.melt", () => captureMeltRun(page));
  await test.step("files tab", () => captureFiles(page));
  await test.step("editor", () => captureEditor(page));
}
