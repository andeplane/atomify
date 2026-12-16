/**
 * Runs the onboarding tour (tourSteps.ts) on top of the shell. driver.js
 * draws the spotlight + popover; this component decides which step shows by
 * polling the store and the DOM, so the tour follows the user's real clicks
 * (and copes with them clicking ahead, canceling a dialog or wandering off).
 * When the current step's element is not on screen, a small tour bar at the
 * bottom says what to do next and offers to end the tour.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Driver } from "driver.js";
import type { ProjectsModel } from "../../store/projects";
import {
  createTourDriver,
  showTourStep,
  type Highlight,
} from "./tourSpotlight";
import "driver.js/dist/driver.css";
import "./tour.css";
import { useStore } from "../../hooks";
import { track } from "../../utils/metrics";
import {
  isPresentable,
  resolveStepIndex,
  TOUR_STEPS,
  type TourContext,
} from "./tourSteps";

const TICK_MS = 250;
const exists = (selector: string) => document.querySelector(selector) !== null;

function tourContext(
  projects: Pick<ProjectsModel, "screen" | "active" | "activeRun">,
): TourContext {
  const screen = projects.screen;
  const active = projects.active;
  const activeRun = projects.activeRun;
  if (screen.name !== "project") {
    return {
      screen: screen.name,
      runLive: false,
      runFinished: false,
      quick: false,
      newProjectOpen: exists('[data-testid="new-project-modal"]'),
    };
  }
  const runLive =
    !!screen.runId &&
    activeRun?.runId === screen.runId &&
    activeRun?.dirName === screen.dirName;
  const runMeta = active?.runs.find((run) => run.runId === screen.runId)?.meta;
  return {
    screen: "project",
    tab: screen.tab,
    filePath: screen.filePath,
    runId: screen.runId,
    runLive,
    runFinished:
      !!screen.runId && !runLive && !!runMeta && runMeta.status !== "running",
    quick: active?.quick ?? false,
    newProjectOpen: exists('[data-testid="new-project-modal"]'),
    inputScript: active?.meta.inputScript,
  };
}

function TourController({ onEnd }: { onEnd: () => void }) {
  const store = useStore();
  const indexRef = useRef(0);
  const driverRef = useRef<Driver | null>(null);
  const shownRef = useRef<Highlight | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  // Over a dialog the bar moves to the top, clear of the dialog's buttons.
  const [barOnTop, setBarOnTop] = useState(false);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const hideSpotlight = useCallback(() => {
    shownRef.current = null;
    if (driverRef.current?.isActive()) {
      driverRef.current.destroy();
    }
  }, []);

  const end = useCallback(
    (completed: boolean) => {
      track(completed ? "Tour.Complete" : "Tour.Skip", {
        step: TOUR_STEPS[indexRef.current]?.id ?? "end",
      });
      hideSpotlight();
      onEndRef.current();
    },
    [hideSpotlight],
  );

  const display = useCallback(
    (ctx: TourContext, index: number) => {
      const step = TOUR_STEPS[index];
      setHint(null);
      const drv = driverRef.current;
      if (!drv) return;
      showTourStep(drv, shownRef, {
        step,
        ctx,
        index,
        advance: () => {
          indexRef.current = index + 1;
          tickRef.current();
        },
        skip: () => end(false),
      });
    },
    [end],
  );

  const showHint = useCallback(
    (hint: string, ctx: TourContext) => {
      hideSpotlight();
      setHint(hint || null);
      setBarOnTop(ctx.newProjectOpen);
    },
    [hideSpotlight],
  );

  const tick = useCallback(() => {
    const ctx = tourContext(store.getState().projects);
    const index = resolveStepIndex(indexRef.current, ctx, exists);
    indexRef.current = index;
    const step = TOUR_STEPS[index];
    if (!step) {
      end(true);
      return;
    }
    if (!isPresentable(step, ctx, exists)) {
      showHint(step.hint, ctx);
    } else {
      display(ctx, index);
    }
  }, [store, end, showHint, display]);

  const tickRef = useRef(tick);
  tickRef.current = tick;

  useEffect(() => {
    track("Tour.Start");
    driverRef.current = createTourDriver();
    tickRef.current();
    const timer = window.setInterval(() => tickRef.current(), TICK_MS);
    return () => {
      window.clearInterval(timer);
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, []);

  if (!hint) {
    return null;
  }
  return (
    <div
      className={`atomify-tour-bar${barOnTop ? " atomify-tour-bar--top" : ""}`}
      data-testid="tour-bar"
      role="status"
    >
      <span className="atomify-tour-bar-label">Tour</span>
      <span style={{ flex: 1 }}>{hint}</span>
      <button
        onClick={() => end(false)}
        data-testid="tour-end"
        className="atomify-tour-bar-end"
      >
        End tour
      </button>
    </div>
  );
}

export default TourController;
