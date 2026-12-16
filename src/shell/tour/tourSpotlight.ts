import { driver, type Config, type Driver } from "driver.js";
import type { RefObject } from "react";
import { TOUR_STEPS, type TourContext, type TourStep } from "./tourSteps";

const POPOVER_ROOM = 240;
const TOUR_OPTIONS: Config = {
  animate: true,
  allowClose: true,
  overlayClickBehavior: "none",
  // Escape would also close the shell's dialogs underneath.
  allowKeyboardControl: false,
  overlayColor: "#04060a",
  overlayOpacity: 0.6,
  stagePadding: 6,
  stageRadius: 10,
  popoverClass: "atomify-tour",
  popoverOffset: 12,
};

export function createTourDriver() {
  return driver({ ...TOUR_OPTIONS });
}

/** Steps the user sees as numbered (the "wait" step is not one). */
const NUMBERED = TOUR_STEPS.filter((step) => step.kind !== "wait");

export interface Highlight {
  id: string;
  element: Element | null;
  rectKey?: string;
}

function needsCentering(rect: DOMRect, side: TourStep["side"]) {
  if (rect.height >= window.innerHeight / 2) return false;
  const bottomLimit =
    window.innerHeight - (side === "bottom" ? POPOVER_ROOM : 0);
  return rect.top < 0 || rect.bottom > bottomLimit;
}

/** Follow layout shifts once driver.js finishes its initial highlight animation. */
function refreshHighlight(drv: Driver, shown: Highlight, step: TourStep) {
  if (drv.getState("__transitionCallback") || !shown.element) return;
  const rect = shown.element.getBoundingClientRect();
  const key = [rect.x, rect.y, rect.width, rect.height]
    .map(Math.round)
    .join(",");
  if (key === shown.rectKey) return;

  // Center off-screen targets once per step, then leave user scrolling alone.
  const firstPlacement = !shown.rectKey;
  shown.rectKey = key;
  if (firstPlacement && needsCentering(rect, step.side)) {
    shown.element.scrollIntoView({ block: "center" });
  }
  drv.refresh();
}

interface StepActions {
  step: TourStep;
  ctx: TourContext;
  index: number;
  advance: () => void;
  skip: () => void;
}

export function showTourStep(
  drv: Driver,
  shownRef: RefObject<Highlight | null>,
  { step, ctx, index, advance, skip }: StepActions,
) {
  const selector = step.target?.(ctx);
  const element = selector ? document.querySelector(selector) : null;
  const shown = shownRef.current;
  if (shown?.id === step.id && shown.element === element) {
    refreshHighlight(drv, shown, step);
    return;
  }

  shownRef.current = { id: step.id, element };
  const number = NUMBERED.indexOf(step) + 1;
  const last = number === NUMBERED.length;
  drv.highlight({
    element: element ?? undefined,
    popover: {
      title: step.title,
      description: step.body,
      side: step.side,
      align: step.align ?? "start",
      showButtons:
        step.kind === "next" ? ["previous", "next", "close"] : ["close"],
      disableButtons: [],
      showProgress: true,
      progressText: `${number} of ${NUMBERED.length}`,
      prevBtnText: "Skip tour",
      nextBtnText: index === 0 ? "Start" : last ? "Finish" : "Next",
      onNextClick: advance,
      onPrevClick: skip,
      onCloseClick: skip,
    },
  });
}
