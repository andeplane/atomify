import { useCallback, type RefObject } from "react";
import type { Visualizer } from "omovi";
import { OrthographicCamera } from "three";
import { useStoreState } from "../hooks";
import { UNIT_SYSTEMS } from "../utils/units";
import { orthographicUnitsPerPixel } from "../utils/scaleBar";
import type { RenderSettings } from "../store/settings";
import type ColorModifier from "../modifiers/colormodifier";
import ColorLegend from "../components/ColorLegend";
import ScaleBar from "../components/ScaleBar";

function useModifierType() {
  const computes = useStoreState((state) => state.simulationStatus.computes);
  const fixes = useStoreState((state) => state.simulationStatus.fixes);
  const variables = useStoreState((state) => state.simulationStatus.variables);
  // Determine the type of the computeName (compute, fix, or variable)
  const getModifierType = (
    name: string | undefined,
  ): "compute" | "fix" | "variable" | undefined => {
    if (!name) return undefined;
    if (computes[name]) return "compute";
    if (fixes[name]) return "fix";
    if (variables[name]) return "variable";
    return undefined;
  };

  return getModifierType;
}

interface Props {
  visualizer?: Visualizer;
  domElement: RefObject<HTMLDivElement | null>;
  renderSettings: RenderSettings;
  colorModifier?: ColorModifier;
  openSettings: () => void;
}

export function ViewAnnotations({
  visualizer,
  domElement,
  renderSettings,
  colorModifier,
  openSettings,
}: Props) {
  const unitStyle = useStoreState((state) => state.simulationStatus.unitStyle);
  const getModifierType = useModifierType();
  const getScaleBarUnitsPerPixel = useCallback(() => {
    if (!visualizer?.isOrthographic() || !domElement.current) {
      return undefined;
    }
    // omovi has no public getter for the active camera.
    const camera = visualizer["camera"];
    return camera instanceof OrthographicCamera
      ? orthographicUnitsPerPixel(camera, domElement.current.clientHeight)
      : undefined;
  }, [visualizer, domElement]);

  return (
    <>
      {colorModifier?.computeName && (
        <ColorLegend
          computeName={colorModifier.computeName}
          minValue={colorModifier.getEffectiveMinValue()}
          maxValue={colorModifier.getEffectiveMaxValue()}
          type={getModifierType(colorModifier.computeName)}
          colormap={colorModifier.colormap}
          onSettingsClick={openSettings}
        />
      )}
      {visualizer &&
        renderSettings.showScaleBar &&
        renderSettings.orthographic && (
          <ScaleBar
            getUnitsPerPixel={getScaleBarUnitsPerPixel}
            unit={unitStyle && UNIT_SYSTEMS[unitStyle].length}
          />
        )}
    </>
  );
}
