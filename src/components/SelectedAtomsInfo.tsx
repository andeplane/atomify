import { UNIT_SYSTEMS } from "../utils/units";
import { Button } from "antd";
import { Particles } from "omovi";
import { useMemo, useState, useEffect, useRef } from "react";
import {
  type AtomData,
  type TimeSeriesData,
  calculateAngle,
  calculateDistance,
  getCanonicalAngleKey,
  getCanonicalDistanceKey,
  recordMeasurements,
} from "./atomMeasurements";
import Figure from "./Figure";
import { useStoreState } from "../hooks";

interface SelectedAtomsInfoProps {
  selectedAtoms: Set<number>;
  particles: Particles | undefined;
  timesteps: number;
  onClearSelection: () => void;
}

// Get atom data for selected atoms
// Note: Not memoized because particle positions update frequently during simulation
function selectedPositions(
  particles: Particles | undefined,
  selectedAtoms: Set<number>,
  atomIdToIndex: Map<number, number>,
): AtomData[] {
  if (!particles) return [];

  const data: AtomData[] = [];
  const selectedArray = Array.from(selectedAtoms).slice(0, 3); // Only show first 3

  for (const atomId of selectedArray) {
    // Find array index for this atom ID using O(1) Map lookup
    const arrayIndex = atomIdToIndex.get(atomId);
    if (arrayIndex === undefined) continue;

    const position = particles.getPosition(arrayIndex);

    data.push({
      atomId,
      position: [position.x, position.y, position.z],
    });
  }

  return data;
}

interface MeasurementRowProps {
  label: string;
  value: string;
  unit: string;
  plotKey: string;
  timeSeriesData: TimeSeriesData;
  onPlotClick: (key: string) => void;
}

const MeasurementRow = ({
  label,
  value,
  unit,
  plotKey,
  timeSeriesData,
  onPlotClick,
}: MeasurementRowProps) => {
  const hasData = timeSeriesData[plotKey]?.data.length > 0;

  return (
    <div
      style={{ fontFamily: "monospace", fontSize: "11px", lineHeight: "1.5" }}
    >
      {hasData ? (
        <Button
          type="link"
          size="small"
          onClick={() => onPlotClick(plotKey)}
          style={{
            padding: 0,
            fontSize: "11px",
            height: "auto",
            fontFamily: "monospace",
          }}
        >
          {label}: {value} {unit}
        </Button>
      ) : (
        <span>
          {label}: {value} {unit}
        </span>
      )}
    </div>
  );
};

function useResetMeasurements(
  selectedAtoms: Set<number>,
  setTimeSeriesData: React.Dispatch<React.SetStateAction<TimeSeriesData>>,
) {
  const prevSelectedAtomsRef = useRef<Set<number>>(new Set());
  const prevRunningRef = useRef<boolean>(false);
  const running = useStoreState((state) => state.simulation.running);
  // Clear time-series data when simulation starts (running goes from false to true)
  useEffect(() => {
    const prevRunning = prevRunningRef.current;
    const currentRunning = running;

    // When simulation starts (running transitions from false to true), clear data
    if (!prevRunning && currentRunning) {
      setTimeSeriesData({});
    }

    prevRunningRef.current = currentRunning;
  }, [running, setTimeSeriesData]);

  // Clear time-series data when selection changes
  useEffect(() => {
    const prevSelected = prevSelectedAtomsRef.current;
    const currentSelected = selectedAtoms;

    // Check if selection has changed (atoms added or removed)
    const selectionChanged =
      prevSelected.size !== currentSelected.size ||
      Array.from(prevSelected).some((id) => !currentSelected.has(id));

    if (selectionChanged) {
      setTimeSeriesData({});
      prevSelectedAtomsRef.current = new Set(currentSelected);
    }
  }, [selectedAtoms, setTimeSeriesData]);
}

/** Keep the first slot per atom because periodic images repeat IDs. */
function useAtomSlots(particles: Particles | undefined) {
  return useMemo(() => {
    if (!particles) return new Map<number, number>();
    const map = new Map<number, number>();
    particles.indices.forEach((atomId: number, arrayIndex: number) => {
      if (!map.has(atomId)) map.set(atomId, arrayIndex);
    });
    return map;
  }, [particles]);
}

const SelectedAtomsInfo = ({
  selectedAtoms,
  particles,
  timesteps,
  onClearSelection,
}: SelectedAtomsInfoProps) => {
  const [timeSeriesData, setTimeSeriesData] = useState<TimeSeriesData>({});
  const [visiblePlot, setVisiblePlot] = useState<string | null>(null);
  const prevTimestepsRef = useRef<number>(0);

  // Get running state from store
  const unitStyle = useStoreState((state) => state.simulationStatus.unitStyle);
  const lengthUnit = unitStyle
    ? UNIT_SYSTEMS[unitStyle].length
    : "simulation units";

  useResetMeasurements(selectedAtoms, setTimeSeriesData);
  const atomIdToIndex = useAtomSlots(particles);

  // Track measurements over time
  useEffect(() => {
    if (!particles || selectedAtoms.size === 0 || selectedAtoms.size > 3) {
      return;
    }

    // Only update if timesteps have changed
    if (timesteps === prevTimestepsRef.current) {
      return;
    }
    prevTimestepsRef.current = timesteps;

    const positions = selectedPositions(
      particles,
      selectedAtoms,
      atomIdToIndex,
    );
    if (positions.length < 2) return;
    setTimeSeriesData((previous) =>
      recordMeasurements(previous, positions, timesteps),
    );
  }, [particles, selectedAtoms, timesteps, atomIdToIndex]);

  if (selectedAtoms.size === 0) {
    return null;
  }

  const atomData = selectedPositions(particles, selectedAtoms, atomIdToIndex);

  return (
    <div className="selected-atoms-info">
      <div
        style={{ fontWeight: "bold", marginBottom: "10px", fontSize: "14px" }}
      >
        Selected Atoms ({selectedAtoms.size})
      </div>

      {atomData.map((atom) => (
        <div
          key={atom.atomId}
          style={{ marginBottom: "10px", fontSize: "12px" }}
        >
          <div style={{ fontWeight: "bold" }}>Atom {atom.atomId}</div>
          <div style={{ fontFamily: "monospace", fontSize: "11px" }}>
            Position: ({atom.position[0].toFixed(2)},{" "}
            {atom.position[1].toFixed(2)}, {atom.position[2].toFixed(2)})
          </div>
        </div>
      ))}

      {selectedAtoms.size > 3 && (
        <div
          style={{
            fontSize: "12px",
            fontStyle: "italic",
            marginBottom: "10px",
          }}
        >
          + {selectedAtoms.size - 3} more atoms selected
        </div>
      )}

      {/* Distance for 2 atoms */}
      {atomData.length === 2 &&
        (() => {
          const distanceKey = getCanonicalDistanceKey([
            atomData[0].atomId,
            atomData[1].atomId,
          ]);
          const distance = calculateDistance(
            atomData[0].position,
            atomData[1].position,
          );

          return (
            <div
              style={{
                marginTop: "10px",
                paddingTop: "10px",
                borderTop: "1px solid rgba(255, 255, 255, 0.2)",
              }}
            >
              <div
                style={{
                  fontWeight: "bold",
                  fontSize: "12px",
                  marginBottom: "5px",
                }}
              >
                Geometry
              </div>
              <MeasurementRow
                label="Distance"
                value={distance.toFixed(3)}
                unit={lengthUnit}
                plotKey={distanceKey}
                timeSeriesData={timeSeriesData}
                onPlotClick={setVisiblePlot}
              />
            </div>
          );
        })()}

      {/* Distances and angles for 3 atoms */}
      {atomData.length === 3 &&
        (() => {
          const distanceMeasurements = [
            {
              label: `d(${atomData[0].atomId}-${atomData[1].atomId})`,
              value: calculateDistance(
                atomData[0].position,
                atomData[1].position,
              ).toFixed(3),
              unit: lengthUnit,
              plotKey: getCanonicalDistanceKey([
                atomData[0].atomId,
                atomData[1].atomId,
              ]),
            },
            {
              label: `d(${atomData[1].atomId}-${atomData[2].atomId})`,
              value: calculateDistance(
                atomData[1].position,
                atomData[2].position,
              ).toFixed(3),
              unit: lengthUnit,
              plotKey: getCanonicalDistanceKey([
                atomData[1].atomId,
                atomData[2].atomId,
              ]),
            },
            {
              label: `d(${atomData[0].atomId}-${atomData[2].atomId})`,
              value: calculateDistance(
                atomData[0].position,
                atomData[2].position,
              ).toFixed(3),
              unit: lengthUnit,
              plotKey: getCanonicalDistanceKey([
                atomData[0].atomId,
                atomData[2].atomId,
              ]),
            },
          ];

          const angleMeasurements = [
            {
              label: `∠${atomData[1].atomId}-${atomData[0].atomId}-${atomData[2].atomId}`,
              value: calculateAngle(
                atomData[1].position,
                atomData[0].position,
                atomData[2].position,
              ).toFixed(1),
              unit: "°",
              plotKey: getCanonicalAngleKey(atomData[0].atomId, [
                atomData[1].atomId,
                atomData[2].atomId,
              ]),
            },
            {
              label: `∠${atomData[0].atomId}-${atomData[1].atomId}-${atomData[2].atomId}`,
              value: calculateAngle(
                atomData[0].position,
                atomData[1].position,
                atomData[2].position,
              ).toFixed(1),
              unit: "°",
              plotKey: getCanonicalAngleKey(atomData[1].atomId, [
                atomData[0].atomId,
                atomData[2].atomId,
              ]),
            },
            {
              label: `∠${atomData[0].atomId}-${atomData[2].atomId}-${atomData[1].atomId}`,
              value: calculateAngle(
                atomData[0].position,
                atomData[2].position,
                atomData[1].position,
              ).toFixed(1),
              unit: "°",
              plotKey: getCanonicalAngleKey(atomData[2].atomId, [
                atomData[0].atomId,
                atomData[1].atomId,
              ]),
            },
          ];

          return (
            <div
              style={{
                marginTop: "10px",
                paddingTop: "10px",
                borderTop: "1px solid rgba(255, 255, 255, 0.2)",
              }}
            >
              <div
                style={{
                  fontWeight: "bold",
                  fontSize: "12px",
                  marginBottom: "5px",
                }}
              >
                Geometry
              </div>
              <div style={{ fontFamily: "monospace", fontSize: "11px" }}>
                {distanceMeasurements.map((measurement, idx) => (
                  <MeasurementRow
                    key={idx}
                    label={measurement.label}
                    value={measurement.value}
                    unit={measurement.unit}
                    plotKey={measurement.plotKey}
                    timeSeriesData={timeSeriesData}
                    onPlotClick={setVisiblePlot}
                  />
                ))}
              </div>
              <div style={{ marginTop: "5px" }}>
                {angleMeasurements.map((measurement, idx) => (
                  <MeasurementRow
                    key={idx}
                    label={measurement.label}
                    value={measurement.value}
                    unit={measurement.unit}
                    plotKey={measurement.plotKey}
                    timeSeriesData={timeSeriesData}
                    onPlotClick={setVisiblePlot}
                  />
                ))}
              </div>
            </div>
          );
        })()}

      <Button
        size="small"
        onClick={onClearSelection}
        style={{ marginTop: "10px", width: "100%" }}
      >
        Clear Selection (Esc)
      </Button>

      <div
        style={{
          fontSize: "11px",
          fontStyle: "italic",
          color: "rgba(255, 255, 255, 0.6)",
          marginTop: "8px",
          textAlign: "center",
        }}
      >
        Hold shift to select more particles
      </div>

      {/* Plot modals */}
      {visiblePlot &&
        timeSeriesData[visiblePlot] &&
        (() => {
          const getPlotName = (key: string): string => {
            if (key.startsWith("distance-")) {
              const ids = key.replace("distance-", "").split("-");
              return `Distance ${ids[0]}-${ids[1]}`;
            } else if (key.startsWith("angle-")) {
              const ids = key.replace("angle-", "").split("-");
              return `Angle ${ids[0]}-${ids[1]}-${ids[2]}`;
            }
            return key;
          };

          return (
            <Figure
              plotData={{
                data1D: timeSeriesData[visiblePlot],
                xLabel: "Timestep",
                yLabel: visiblePlot.startsWith("distance")
                  ? `Distance (${lengthUnit})`
                  : "Angle (°)",
                name: getPlotName(visiblePlot),
              }}
              onClose={() => setVisiblePlot(null)}
            />
          );
        })()}
    </div>
  );
};

export default SelectedAtomsInfo;
