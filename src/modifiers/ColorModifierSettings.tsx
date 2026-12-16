import { GROUP_LABEL_PREFIX } from "../utils/lammpsGroups";
import {
  Modal,
  Select,
  Divider,
  InputNumber,
  Checkbox,
  Button,
  Space,
} from "antd";
import { useEngine, useStoreState, useStoreActions } from "../hooks";
import { useCallback, useState } from "react";
import { track } from "../utils/metrics";
const { Option, OptGroup } = Select;

function rangeBound(
  custom: number | null,
  { observed, fallback }: { observed: number; fallback: number },
) {
  return custom ?? (isFinite(observed) ? observed : fallback);
}

function useColorRange() {
  const colorModifier = useEngine().colorModifier;
  const [useCustomRange, setUseCustomRange] = useState(
    colorModifier?.customMinValue !== undefined ||
      colorModifier?.customMaxValue !== undefined,
  );
  const [customMin, setCustomMin] = useState<number | null>(
    colorModifier?.customMinValue ?? null,
  );
  const [customMax, setCustomMax] = useState<number | null>(
    colorModifier?.customMaxValue ?? null,
  );

  const handleCustomRangeToggle = useCallback(
    (checked: boolean) => {
      if (!colorModifier) return;
      setUseCustomRange(checked);
      if (!checked) {
        colorModifier.customMinValue = undefined;
        colorModifier.customMaxValue = undefined;
      } else {
        colorModifier.customMinValue = rangeBound(customMin, {
          observed: colorModifier.globalMinValue,
          fallback: 0,
        });
        colorModifier.customMaxValue = rangeBound(customMax, {
          observed: colorModifier.globalMaxValue,
          fallback: 1,
        });
        setCustomMin(colorModifier.customMinValue);
        setCustomMax(colorModifier.customMaxValue);
      }
    },
    [colorModifier, customMin, customMax],
  );

  const handleMinChange = useCallback(
    (value: number | null) => {
      if (!colorModifier) return;
      setCustomMin(value);
      if (value !== null && useCustomRange) {
        colorModifier.customMinValue = value;
      }
    },
    [colorModifier, useCustomRange],
  );

  const handleMaxChange = useCallback(
    (value: number | null) => {
      if (!colorModifier) return;
      setCustomMax(value);
      if (value !== null && useCustomRange) {
        colorModifier.customMaxValue = value;
      }
    },
    [colorModifier, useCustomRange],
  );

  const handleResetRange = useCallback(() => {
    if (!colorModifier) return;
    colorModifier.resetMinMax = true;
    setCustomMin(null);
    setCustomMax(null);
    colorModifier.customMinValue = undefined;
    colorModifier.customMaxValue = undefined;
    setUseCustomRange(false);
  }, [colorModifier]);

  return {
    useCustomRange,
    customMin,
    customMax,
    handleCustomRangeToggle,
    handleMinChange,
    handleMaxChange,
    handleResetRange,
  };
}

const ColorModifierSettings = ({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) => {
  const computes = useStoreState((state) => state.simulationStatus.computes);
  const setParticleStylesUpdated = useStoreActions(
    (actions) => actions.render.setParticleStylesUpdated,
  );
  const colorModifier = useEngine().colorModifier;
  const [selectedValue, setSelectedValue] = useState(
    colorModifier?.computeName ?? "type",
  );
  const refreshRendering = useStoreActions(
    (a) => a.processing.runPostTimestepRendering,
  );
  const perAtomComputes = Object.values(computes).filter(
    (compute) => compute.isPerAtom,
  );

  const {
    useCustomRange,
    customMin,
    customMax,
    handleCustomRangeToggle,
    handleMinChange,
    handleMaxChange,
    handleResetRange,
  } = useColorRange();
  const onChange = useCallback(
    (value: string) => {
      if (!colorModifier) return;
      setSelectedValue(value);
      if (value !== "type") {
        track("Settings.Render.ColorBy", {
          value: "Compute",
          name: "ParticleType",
        });
        colorModifier.computeName = value;
      } else {
        track("Settings.Render.ColorBy", { value: "ParticleType" });
        colorModifier.computeName = undefined;
      }
      setParticleStylesUpdated(true);
      if (value === "type" || value.startsWith(GROUP_LABEL_PREFIX))
        void refreshRendering();
    },
    [colorModifier, setParticleStylesUpdated, refreshRendering],
  );

  const handleColormapChange = useCallback(
    (value: string) => {
      if (!colorModifier) return;
      colorModifier.colormap = value;
      track("Settings.Render.Colormap", { colormap: value });
    },
    [colorModifier],
  );

  if (!colorModifier) return null;

  const showRangeControls = selectedValue !== "type";
  const coloringGroup = selectedValue.startsWith(GROUP_LABEL_PREFIX);

  const colormapOptions = [
    "jet",
    "viridis",
    "magma",
    "plasma",
    "inferno",
    "cool",
    "hot",
    "hsv",
    "rainbow",
    "portland",
    "warm",
    "coolwarm",
    "seismic",
    "rdbu",
  ];

  return (
    <Modal
      title="Particle color settings"
      open={open}
      footer={null}
      onCancel={onClose}
      width={480}
    >
      <Space direction="vertical" style={{ width: "100%" }} size="large">
        <div>
          <div style={{ marginBottom: 8, fontWeight: 500 }}>Color by:</div>
          <Select
            aria-label="Color by"
            value={selectedValue}
            style={{ width: "100%" }}
            onChange={onChange}
          >
            <Option value="type">Particle type</Option>
            <OptGroup label="Computes">
              {perAtomComputes
                .filter((c) => !c.name.startsWith(GROUP_LABEL_PREFIX))
                .map((compute) => (
                  <Option key={compute.name} value={compute.name}>
                    {compute.name}
                  </Option>
                ))}
            </OptGroup>
            <OptGroup label="Groups">
              {perAtomComputes
                .filter((c) => c.name.startsWith(GROUP_LABEL_PREFIX))
                .map((group) => (
                  <Option key={group.name} value={group.name}>
                    {group.name.slice(GROUP_LABEL_PREFIX.length)}
                  </Option>
                ))}
            </OptGroup>
          </Select>
        </div>

        {showRangeControls && (
          <>
            <Divider style={{ margin: "8px 0" }} />
            <div>
              <div style={{ marginBottom: 8, fontWeight: 500 }}>Colormap:</div>
              <Select
                defaultValue={colorModifier.colormap}
                style={{ width: "100%" }}
                onChange={handleColormapChange}
              >
                {colormapOptions.map((cm) => (
                  <Option key={cm} value={cm}>
                    {cm.charAt(0).toUpperCase() + cm.slice(1)}
                  </Option>
                ))}
              </Select>
            </div>
          </>
        )}

        {coloringGroup && (
          <div>Group colors: 0 = outside the group, 1 = member.</div>
        )}
        {showRangeControls && !coloringGroup && (
          <>
            <Divider style={{ margin: "8px 0" }} />

            <div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontWeight: 500, marginBottom: 4 }}>
                  Value Range:
                </div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  Global: [
                  {isFinite(colorModifier.globalMinValue)
                    ? colorModifier.globalMinValue.toExponential(2)
                    : "N/A"}
                  ,{" "}
                  {isFinite(colorModifier.globalMaxValue)
                    ? colorModifier.globalMaxValue.toExponential(2)
                    : "N/A"}
                  ]
                </div>
              </div>

              <Checkbox
                checked={useCustomRange}
                onChange={(e) => handleCustomRangeToggle(e.target.checked)}
                style={{ marginBottom: 12 }}
                disabled={
                  !isFinite(colorModifier.globalMinValue) ||
                  !isFinite(colorModifier.globalMaxValue)
                }
              >
                Use custom range
              </Checkbox>

              {useCustomRange && (
                <Space direction="vertical" style={{ width: "100%" }}>
                  <div>
                    <div style={{ marginBottom: 4, fontSize: 12 }}>
                      Minimum value:
                    </div>
                    <InputNumber
                      value={customMin}
                      onChange={handleMinChange}
                      style={{ width: "100%" }}
                      step={0.1}
                    />
                  </div>
                  <div>
                    <div style={{ marginBottom: 4, fontSize: 12 }}>
                      Maximum value:
                    </div>
                    <InputNumber
                      value={customMax}
                      onChange={handleMaxChange}
                      style={{ width: "100%" }}
                      step={0.1}
                    />
                  </div>
                </Space>
              )}

              <Button
                onClick={handleResetRange}
                style={{ marginTop: 12 }}
                size="small"
              >
                Reset global min/max
              </Button>
            </div>
          </>
        )}
      </Space>
    </Modal>
  );
};
export default ColorModifierSettings;
