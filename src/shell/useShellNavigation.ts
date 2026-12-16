import { useCallback, useEffect, useRef, useState } from "react";
import { useStore, useStoreActions, useStoreState } from "../hooks";
import { parseDeepLink, screenToSearch } from "./deepLink";
import type { Screen } from "../store/projects";
import { LAST_PROJECT_KEY } from "./HomeScreen";
import { markTourSeen, shouldAutoStartTour } from "./tour/tourStorage";

function isLinkedProject(
  current: Screen,
  target: Extract<Screen, { name: "project" }>,
) {
  return (
    current.name === target.name &&
    current.dirName === target.dirName &&
    !!(target.runId || target.filePath)
  );
}

function useInitialScreen() {
  const store = useStore();
  const screen = useStoreState((state) => state.projects.screen);
  const initialize = useStoreActions((actions) => actions.projects.initialize);
  const openProject = useStoreActions(
    (actions) => actions.projects.openProject,
  );
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const [linkResolved, setLinkResolved] = useState(false);

  // --- Init + deep link (once) ------------------------------------------------
  const initedRef = useRef(false);
  useEffect(() => {
    if (initedRef.current) {
      return;
    }
    initedRef.current = true;
    async function followDeepLink() {
      await initialize();
      const target = parseDeepLink(window.location.search);
      if (!target) return;
      if (target.name !== PROJECT_SCREEN) {
        setScreen(target);
        return;
      }
      await openProject({ dirName: target.dirName, tab: target.tab });
      const current = store.getState().projects.screen;
      if (isLinkedProject(current, target)) setScreen(target);
    }
    void followDeepLink().finally(() => setLinkResolved(true));
  }, [initialize, openProject, setScreen, store]);

  // --- URL sync ----------------------------------------------------------------
  useEffect(() => {
    if (!linkResolved) {
      return;
    }
    const search = screenToSearch(screen, window.location.search);
    const next = `${window.location.pathname}${search}${window.location.hash}`;
    if (
      next !==
      `${window.location.pathname}${window.location.search}${window.location.hash}`
    ) {
      window.history.replaceState(null, "", next);
    }
  }, [screen, linkResolved]);

  return { screen, linkResolved };
}

const PROJECT_SCREEN = "project";

function useProjectPersistence(screen: Screen) {
  const active = useStoreState((state) => state.projects.active);
  const refreshActive = useStoreActions(
    (actions) => actions.projects.refreshActive,
  );
  const flushPendingSaves = useStoreActions(
    (actions) => actions.projects.flushPendingSaves,
  );
  // --- Remember the last opened project for the Home continue card -------------
  useEffect(() => {
    if (screen.name === PROJECT_SCREEN && active && !active.quick) {
      try {
        localStorage.setItem(LAST_PROJECT_KEY, screen.dirName);
      } catch {
        // best effort
      }
    }
  }, [screen, active]);

  // --- Autosave flush / refresh on visibility + focus (ADR-001 §8) -------------
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingSaves();
      } else {
        void refreshActive();
      }
    };
    const onFocus = () => {
      void refreshActive();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [flushPendingSaves, refreshActive]);
}

function useLiveViewport(screen: Screen) {
  const activeRun = useStoreState((state) => state.projects.activeRun);
  const setLiveViewportVisible = useStoreActions(
    (actions) => actions.app.setLiveViewportVisible,
  );

  // --- Particle streaming gate --------------------------------------------------
  // The processing pipeline only hands new particles to the renderer while
  // the live run-detail screen (the viewport) is visible; this also enables
  // the viewport keyboard shortcuts there.
  const liveDetailVisible =
    screen.name === PROJECT_SCREEN &&
    screen.tab === "runs" &&
    !!screen.runId &&
    activeRun?.runId === screen.runId &&
    activeRun?.dirName === screen.dirName;
  useEffect(() => {
    setLiveViewportVisible(liveDetailVisible);
  }, [liveDetailVisible, setLiveViewportVisible]);
}

export function useShellNavigation() {
  const store = useStore();
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const { screen, linkResolved } = useInitialScreen();
  const [tourOn, setTourOn] = useState(false);

  // --- Onboarding tour ----------------------------------------------------------
  const startTour = useCallback(() => {
    markTourSeen();
    setScreen({ name: "home" });
    setTourOn(true);
  }, [setScreen]);

  // First visit: a brand-new user (no projects, landed on Home) gets the tour.
  const autoTourCheckedRef = useRef(false);
  useEffect(() => {
    if (!linkResolved || autoTourCheckedRef.current) {
      return;
    }
    autoTourCheckedRef.current = true;
    const state = store.getState().projects;
    if (
      state.screen.name === "home" &&
      state.projects.length === 0 &&
      shouldAutoStartTour()
    ) {
      startTour();
    }
  }, [linkResolved, store, startTour]);

  useProjectPersistence(screen);
  useLiveViewport(screen);
  return { screen, startTour, tourOn, setTourOn };
}
