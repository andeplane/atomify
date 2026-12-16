import { useEffect } from "react";
import { useEngineState, useStoreActions, useStoreState } from "../hooks";
import type { ShellUI } from "../shell/ShellContext";
import type { Visualizer } from "omovi";
import type { LammpsWeb } from "../types";

// Keys 1 through 9, ordered by increasing timesteps per streamed frame.
const SYNC_FREQUENCIES = [1, 2, 4, 6, 10, 20, 50, 100, 200];
const SPEED_SHORTCUTS = new Map(
  SYNC_FREQUENCIES.map((speed, index) => [String(index + 1), speed] as const),
);

function acceptsShortcut(ev: KeyboardEvent) {
  const interacting = ev
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.matches(
            'input, textarea, select, button, a[href], [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="spinbutton"]',
          )),
    );
  return !(
    interacting ||
    ev.defaultPrevented ||
    ev.isComposing ||
    ev.repeat ||
    ev.ctrlKey ||
    ev.metaKey ||
    ev.altKey ||
    document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')
  );
}

function copyCamera(visualizer: Visualizer, notify: ShellUI["notify"]) {
  const cameraPosition = visualizer.getCameraPosition();
  const cameraTarget = visualizer.getCameraTarget();
  const output = `#/camera position ${cameraPosition.x.toFixed(1)} ${cameraPosition.y.toFixed(1)} ${cameraPosition.z.toFixed(1)}\n#/camera target ${cameraTarget.x.toFixed(1)} ${cameraTarget.y.toFixed(1)} ${cameraTarget.z.toFixed(1)}`;
  void navigator.clipboard.writeText(output);
  notify.info({
    message: "Copied camera position and target to clipboard.",
  });
}

interface ViewportActions {
  changeSpeed: (speed: number) => void;
  togglePause: () => void;
  copyCamera: () => void;
  togglePan: () => void;
}

function applyShortcut(ev: KeyboardEvent, actions: ViewportActions) {
  const speed = SPEED_SHORTCUTS.get(ev.key);
  if (speed !== undefined) actions.changeSpeed(speed);
  if (ev.key === " ") actions.togglePause();
  if (ev.key === "c") actions.copyCamera();
  if (ev.key.toLowerCase() === "p") actions.togglePan();
}

export function useViewportShortcuts(
  lammps: LammpsWeb | undefined,
  notify: ShellUI["notify"],
) {
  const setPaused = useStoreActions((actions) => actions.simulation.setPaused);
  const simulationSettings = useStoreState(
    (state) => state.settings.simulation,
  );
  const setSimulationSettings = useStoreActions(
    (actions) => actions.settings.setSimulation,
  );
  const running = useStoreState((state) => state.simulation.running);
  const liveViewportVisible = useStoreState(
    (state) => state.app.liveViewportVisible,
  );
  const visualizer = useEngineState((objects) => objects.visualizer);
  const panMode = useStoreState((state) => state.render.panMode);
  const setPanMode = useStoreActions((actions) => actions.render.setPanMode);

  useEffect(() => {
    function onKeyDown(ev: KeyboardEvent) {
      if (!liveViewportVisible || !acceptsShortcut(ev)) return;
      applyShortcut(ev, {
        changeSpeed(speed) {
          setSimulationSettings({ ...simulationSettings, speed });
          notify.info({ message: `Setting simulation speed to ${speed}.` });
        },
        togglePause() {
          if (!running) return;
          ev.preventDefault();
          // The engine proxy owns the paused state.
          setPaused(!(lammps?.isPaused() ?? false));
        },
        copyCamera: () => {
          if (visualizer) copyCamera(visualizer, notify);
        },
        togglePan: () => setPanMode(!panMode),
      });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lammps,
    running,
    liveViewportVisible,
    visualizer,
    notify,
    setPaused,
    panMode,
    setPanMode,
    setSimulationSettings,
    simulationSettings,
  ]);

  // P only works while the live viewport is visible, so leave pan mode
  // there too: otherwise a view-only run's 3D view would keep panning on
  // left-drag with no way to switch it back.
  useEffect(() => {
    if (!liveViewportVisible && panMode) setPanMode(false);
  }, [liveViewportVisible, panMode, setPanMode]);

  // The speed setting is how often the engine syncs (and streams a frame).
  // The proxy owns the value and forwards changes to the worker.
  useEffect(() => {
    lammps?.setSyncFrequency(simulationSettings.speed);
  }, [lammps, simulationSettings.speed]);
}
