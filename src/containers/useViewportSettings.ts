import { useEffect } from "react";
import type { Visualizer } from "omovi";
import type { RenderSettings } from "../store/settings";
import { applyAmbientOcclusion } from "../utils/ambientOcclusion";
import { applyLighting } from "../utils/lighting";

const SHININESS = 50;

function postProcessing(settings: RenderSettings) {
  return {
    ssao: {
      enabled: settings.ssao,
      radius: settings.ssaoRadius,
      intensity: settings.ssaoIntensity,
    },
  };
}

export function initializeViewport(
  visualizer: Visualizer,
  renderSettings: RenderSettings,
) {
  visualizer.materials.particles.shininess = SHININESS;
  visualizer.initPostProcessing(postProcessing(renderSettings));
  applyAmbientOcclusion(visualizer, renderSettings);
  applyLighting(visualizer, renderSettings);
}

export function useViewportSettings(
  visualizer: Visualizer | undefined,
  renderSettings: RenderSettings,
) {
  useEffect(() => {
    if (!visualizer) return;
    if (visualizer.isPostProcessingEnabled()) {
      visualizer.updatePostProcessingSettings(postProcessing(renderSettings));
    }
    if (visualizer.isPostProcessingEnabled())
      applyAmbientOcclusion(visualizer, renderSettings);
    applyLighting(visualizer, renderSettings);
    visualizer.setOrthographic(renderSettings.orthographic);
  }, [renderSettings, visualizer]);
  useEffect(() => {
    if (visualizer) {
      // Camera controls and particle picking are always on (the embed
      // config that could disable them is gone with embedded mode).
      visualizer.setControlsEnabled(true);
      visualizer.setPickingEnabled(true);
    }
  }, [visualizer]);
}
