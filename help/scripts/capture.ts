import { expect, type Page } from "@playwright/test";
import { shot as saveShot } from "./shots";

// Filtering affects file writes only. Every stage still runs to set up the next one.
const ONLY = process.env.SHOTS?.split(",").map((s) => s.trim());
export const shot: typeof saveShot = async (page, name, ...rest) => {
  if (ONLY && !ONLY.includes(name)) return;
  await saveShot(page, name, ...rest);
};

export const LONG = 900_000;

export async function waitCompleted(page: Page, timeout = LONG): Promise<void> {
  await expect(page.getByTestId("status-pill-completed").first()).toBeVisible({
    timeout,
  });
}
