import { useCallback, useEffect, useRef } from "react";
import type { Bonds, Particles, Visualizer } from "omovi";
import { useEngineState, useStoreActions, useStoreState } from "../hooks";
import { syncParticleAttributes } from "../rendering/particleAttributes";

function usePrevious<T>(current: T) {
  const previous = useRef<T | undefined>(undefined);
  useEffect(() => {
    previous.current = current;
  });
  return previous.current;
}

function removeReplaced(
  visualizer: Visualizer,
  previous: Particles | Bonds | undefined,
  current: Particles | Bonds | undefined,
) {
  if (!previous || previous === current) return;
  visualizer.remove(previous);
  previous.dispose();
}

function useSceneCamera(visualizer: Visualizer | undefined) {
  const cameraPosition = useStoreState(
    (state) => state.simulation.cameraPosition,
  );
  const cameraTarget = useStoreState((state) => state.simulation.cameraTarget);
  useEffect(() => {
    if (cameraPosition && visualizer) {
      visualizer.setCameraPosition(cameraPosition);
    }
  }, [cameraPosition, visualizer]);

  useEffect(() => {
    if (cameraTarget && visualizer) {
      visualizer.setCameraTarget(cameraTarget);
    }
  }, [cameraTarget, visualizer]);
}

/** Bind the current frame, including the cached frame of a completed run. */
export function useSceneObjects(visualizer: Visualizer | undefined) {
  const particles = useEngineState((objects) => objects.particles);
  const bonds = useEngineState((objects) => objects.bonds);
  const refreshParticleStyles = useStoreActions(
    (actions) => actions.render.setParticleStylesUpdated,
  );
  const refreshRendering = useStoreActions(
    (actions) => actions.processing.runPostTimestepRendering,
  );
  const styledVisualizer = useRef<Visualizer | null>(null);

  const prepareStyles = useCallback(
    (visualizer: Visualizer, particles: Particles) => {
      // A completed run can predate this viewport. Bind attributes and restore
      // styles from the cached frame even when no further timestep will arrive.
      syncParticleAttributes(visualizer, particles);
      if (styledVisualizer.current !== visualizer) {
        styledVisualizer.current = visualizer;
        refreshParticleStyles(true);
        refreshRendering();
      }
    },
    [refreshParticleStyles, refreshRendering],
  );

  const prevParticles = usePrevious(particles);
  useSceneCamera(visualizer);
  const prevBonds = usePrevious(bonds);
  useEffect(() => {
    if (!visualizer) return;
    removeReplaced(visualizer, prevParticles, particles);
    if (particles) {
      prepareStyles(visualizer, particles);
      visualizer.add(particles);
    }

    removeReplaced(visualizer, prevBonds, bonds);
    if (bonds) {
      visualizer.add(bonds);
    }
  }, [particles, prevParticles, prevBonds, bonds, visualizer, prepareStyles]);

  return particles;
}
