/**
 * The 3D view's scene overlays derived from the simulation status: the
 * camera clipping planes, the simulation box and the walls, rebuilt when
 * the box, walls or their render settings change.
 */

import { useCallback, useEffect, useRef } from "react";
import type { Visualizer } from "omovi";
import * as THREE from "three";
import { useStoreState } from "../hooks";
import type { RenderSettings } from "../store/settings";
import {
  createBoxGeometry,
  calculateBoxRadius,
  getSimulationBoxBounds,
} from "../utils/boxGeometry";
import { createWallGroup } from "../utils/wallGeometry";

// Type guard for Visualizer with updateCameraPlanes method
interface VisualizerWithCameraPlanes extends Visualizer {
  updateCameraPlanes: (box: THREE.Box3) => void;
}

function visualizerHasCameraPlanes(
  v: Visualizer,
): v is VisualizerWithCameraPlanes {
  return (
    "updateCameraPlanes" in v && typeof v.updateCameraPlanes === "function"
  );
}

function disposeOverlay(
  ref: { current: THREE.Group | null },
  visualizer: Visualizer | undefined,
) {
  const group = ref.current;
  if (!group) return;
  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.dispose();
    if (child.material instanceof THREE.Material) child.material.dispose();
  });
  if (visualizer?.scene && group.parent === visualizer.scene)
    visualizer.scene.remove(group);
  ref.current = null;
}

export function useSimulationBoxOverlays(
  visualizer: Visualizer | undefined,
  renderSettings: Pick<RenderSettings, "showSimulationBox" | "showWalls">,
) {
  const simulationBox = useStoreState((state) => state.simulationStatus.box);
  const simulationOrigo = useStoreState(
    (state) => state.simulationStatus.origo,
  );
  const dimension = useStoreState((state) => state.simulationStatus.dimension);
  const walls = useStoreState((state) => state.simulationStatus.walls);
  const boxGroupRef = useRef<THREE.Group | null>(null);
  const wallGroupRef = useRef<THREE.Group | null>(null);

  const disposeBoxGroup = useCallback(
    () => disposeOverlay(boxGroupRef, visualizer),
    [visualizer],
  );
  const disposeWallGroup = useCallback(
    () => disposeOverlay(wallGroupRef, visualizer),
    [visualizer],
  );

  // Update camera planes based on simulation box bounds
  useEffect(() => {
    if (!visualizer) {
      return;
    }

    // If simulation box is available, use it to update camera planes
    // This takes precedence over system bounds from particles/bonds
    if (
      simulationBox &&
      simulationOrigo &&
      visualizerHasCameraPlanes(visualizer)
    ) {
      const boundingBox = getSimulationBoxBounds(
        simulationBox,
        simulationOrigo,
      );
      visualizer.updateCameraPlanes(boundingBox);
    }
    // Note: Camera planes are also updated automatically when particles/bonds are added
    // (as a fallback if simulation box is not available)
  }, [visualizer, simulationBox, simulationOrigo]);

  // Handle simulation box visualization
  useEffect(() => {
    if (!visualizer) {
      return;
    }

    disposeBoxGroup();
    if (renderSettings.showSimulationBox && simulationBox && simulationOrigo) {
      const radius = calculateBoxRadius(simulationBox);
      const boxGroup = createBoxGeometry(
        simulationBox,
        simulationOrigo,
        radius,
      );
      boxGroupRef.current = boxGroup;
      visualizer.scene.add(boxGroup);
    }
  }, [
    visualizer,
    simulationBox,
    simulationOrigo,
    renderSettings.showSimulationBox,
    disposeBoxGroup,
  ]);

  // Handle wall visualization
  useEffect(() => {
    if (!visualizer) {
      return;
    }

    disposeWallGroup();
    if (
      renderSettings.showWalls &&
      walls.length &&
      simulationBox &&
      simulationOrigo
    ) {
      const wallGroup = createWallGroup(
        walls,
        simulationBox,
        simulationOrigo,
        dimension,
      );
      wallGroupRef.current = wallGroup;
      visualizer.scene.add(wallGroup);
    }
  }, [
    visualizer,
    walls,
    simulationBox,
    simulationOrigo,
    dimension,
    renderSettings.showWalls,
    disposeWallGroup,
  ]);

  return { disposeBoxGroup, disposeWallGroup };
}
