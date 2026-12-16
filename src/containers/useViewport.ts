import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Visualizer, type ParticleClickEvent } from "omovi";
import {
  useEngine,
  useEngineState,
  useStoreActions,
  useStoreState,
} from "../hooks";
import type { RenderSettings } from "../store/settings";
import { installParticleAttributes } from "../rendering/particleAttributes";
import { initializeViewport, useViewportSettings } from "./useViewportSettings";
import { remapLeftDragToPan } from "../utils/leftDragPan";
import { selectionAfterClick } from "./atomSelection";
import { useSceneObjects } from "./useSceneObjects";
import { useSimulationBoxOverlays } from "./useSimulationBoxOverlays";

function offerVR(
  visualizer: Visualizer,
  container: RefObject<HTMLDivElement | null>,
) {
  if (!navigator.xr) return;
  navigator.xr
    .isSessionSupported("immersive-vr")
    .then((supported) => {
      if (!supported || !container.current) return;
      const button = visualizer.enableXR();
      if (button) container.current.appendChild(button);
    })
    .catch((err) => console.warn("Failed to check for WebXR support:", err));
}

function createVisualizer(
  domElement: HTMLDivElement,
  setSelectedAtoms: React.Dispatch<React.SetStateAction<Set<number>>>,
) {
  const visualizer = new Visualizer({
    domElement,
    onParticleClick: (event: ParticleClickEvent) => {
      setSelectedAtoms((previous) => {
        const next = selectionAfterClick(previous, event);
        visualizer.clearSelection();
        const selected = true;
        next.forEach((index) => visualizer.setSelected(index, selected));
        return next;
      });
    },
  });
  installParticleAttributes(visualizer);
  return visualizer;
}

function usePicking(visualizer: Visualizer | undefined) {
  const [selectedAtoms, setSelectedAtoms] = useState<Set<number>>(new Set());
  const handleClearSelection = useCallback(() => {
    setSelectedAtoms(new Set());
    if (visualizer) {
      visualizer.clearSelection();
    }
  }, [visualizer]);

  // Add Esc key handler to clear selection
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && selectedAtoms.size > 0) {
        handleClearSelection();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedAtoms, handleClearSelection]);

  return { selectedAtoms, setSelectedAtoms, handleClearSelection };
}

function useViewportCleanup({
  visualizer,
  renderSettings,
  pane,
}: {
  visualizer: Visualizer | undefined;
  renderSettings: RenderSettings;
  pane: boolean;
}) {
  const engine = useEngine();
  // Camera planes, simulation box and walls (useSimulationBoxOverlays.ts).
  const { disposeBoxGroup, disposeWallGroup } = useSimulationBoxOverlays(
    visualizer,
    renderSettings,
  );

  useEffect(() => {
    return () => {
      disposeBoxGroup();
      disposeWallGroup();
      if (visualizer) {
        visualizer.dispose();
        if (pane) {
          // In the legacy shell View never unmounts, so the registry keeping
          // a reference was harmless. The run-detail pane mounts/unmounts per
          // navigation: release the disposed instance so the next mount's
          // creation effect (guarded by `!visualizer`) builds a fresh one.
          engine.setVisualizer(undefined);
        }
      }
    };
  }, [visualizer, disposeBoxGroup, disposeWallGroup, pane, engine]);
}

export function useViewport({
  visible,
  pane,
}: {
  visible: boolean;
  pane: boolean;
}) {
  const [loading, setLoading] = useState(false);
  // The live render objects are the EngineRegistry's, not store state.
  const engine = useEngine();
  const visualizer = useEngineState((objects) => objects.visualizer);
  const panMode = useStoreState((state) => state.render.panMode);

  const refreshParticleStyles = useStoreActions(
    (actions) => actions.render.setParticleStylesUpdated,
  );
  const renderSettings = useStoreState((state) => state.settings.render);
  const domElement = useRef<HTMLDivElement | null>(null);
  const loadedWorkdir = useStoreState(
    (state) => state.simulation.loadedWorkdir,
  );
  const { selectedAtoms, setSelectedAtoms, handleClearSelection } =
    usePicking(visualizer);
  // Pan mode (toggled with P): left-drag pans, for trackpads and browsers
  // where right-drag is unavailable. Right-drag keeps panning either way.
  useEffect(() => {
    if (!panMode || !visualizer || !domElement.current) return;
    return remapLeftDragToPan(
      domElement.current,
      visualizer.renderer.getRawRenderer().domElement,
    );
  }, [panMode, visualizer]);

  useEffect(() => {
    if (domElement.current && !loading && !visualizer) {
      setLoading(true);

      const newVisualizer = createVisualizer(
        domElement.current,
        setSelectedAtoms,
      );
      engine.setVisualizer(newVisualizer);
      refreshParticleStyles(true);
      setLoading(false);
      initializeViewport(newVisualizer, renderSettings);
      offerVR(newVisualizer, domElement);
    }
  }, [
    engine,
    refreshParticleStyles,
    visualizer,
    loading,
    renderSettings,
    setSelectedAtoms,
  ]);

  useEffect(() => {
    if (visible && domElement.current) {
      // There is a bug where the height is set to zero when going back to this view
      domElement.current.style.height = pane ? "100%" : "100vh";
    }
    if (visualizer) {
      visualizer.idle = !visible;
    }
  }, [visible, visualizer, pane]);

  // Auto-reset selection when a new run is loaded
  useEffect(() => {
    handleClearSelection();
  }, [loadedWorkdir, handleClearSelection]);

  const particles = useSceneObjects(visualizer);
  useViewportSettings(visualizer, renderSettings);
  useViewportCleanup({ visualizer, renderSettings, pane });
  return {
    domElement,
    visualizer,
    particles,
    renderSettings,
    colorModifier: engine.colorModifier,
    loadedWorkdir,
    panMode,
    selectedAtoms,
    handleClearSelection,
  };
}
