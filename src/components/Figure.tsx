import { Modal, Empty, Button } from "antd";
import { DownloadOutlined } from "@ant-design/icons";
import { Compute, Fix, Variable, PlotData } from "../types";
import { useEffect, useState, useId, useMemo, type ReactNode } from "react";
import { useStoreState } from "../hooks";
import Dygraph from "dygraphs";
import { exportPlotDataToCsv } from "../utils/exportCsv";

const legendFormatter: NonNullable<
  ConstructorParameters<typeof Dygraph>[2]
>["legendFormatter"] = function (data) {
  // Without a hovered point (data.x == null) still list the series
  // names and colors — an empty legend box reads as a bug.
  const hovering = data.x != null;
  let html = '<div class="dygraph-custom-legend">';
  data.series.forEach(function (series) {
    if (!series.isVisible) return;
    const color = series.color;
    html +=
      '<span class="dygraph-legend-dot" style="color: ' +
      color +
      ';">● </span>';
    html += series.labelHTML;
    if (hovering) {
      html += ": " + series.yHTML;
    }
    html += "<br/>";
  });
  html += "</div>";
  return html;
};

/** Legacy default figure size: most of the window, 4:3. */
export function defaultFigureWidth(): number {
  return window.innerWidth < 1000
    ? window.innerWidth * 0.8
    : window.innerWidth * 0.6;
}

type FigureSourceProps =
  | {
      modifier: Fix | Compute | Variable;
      modifierType: "compute" | "fix" | "variable";
      plotData?: never;
    }
  | {
      modifier?: never;
      modifierType?: never;
      plotData: PlotData;
    };

export type FigureGraphProps = {
  onToggleSyncDataPoints?: (
    name: string,
    type: "compute" | "fix" | "variable",
    value: boolean,
  ) => void;
  width?: number;
  height?: number;
  /** Rendered while there is no data to plot yet. */
  placeholder?: ReactNode;
} & FigureSourceProps;

/**
 * The live dygraphs plot itself (no modal chrome): builds the graph from a
 * compute/fix/variable (or raw PlotData), turns per-timestep data-point
 * syncing on for the modifier while mounted, and refreshes the plot on every
 * synced timestep. Wrapped by the legacy antd Figure below and by the shell's
 * run-detail analysis modal (src/shell/RunAnalysis.tsx).
 */
export const FigureGraph = ({
  modifier,
  modifierType,
  plotData,
  onToggleSyncDataPoints,
  width,
  height,
  placeholder,
}: FigureGraphProps) => {
  const [graph, setGraph] = useState<Dygraph>();
  const timesteps = useStoreState((state) => state.simulationStatus.timesteps);
  const graphId = useId();
  const graphWidth = width ?? defaultFigureWidth();
  const graphHeight = height ?? (graphWidth * 3) / 4;

  const { data1D, xLabel, yLabel, name } = modifier || plotData;
  const plotConfig = useMemo(
    () => ({ data1D, xLabel, yLabel, name }),
    [data1D, xLabel, yLabel, name],
  );

  // Store updates recreate modifier objects. Subscribe by name so a streamed
  // sample cannot cause a second subscription and another store update.
  const modifierName = modifier?.name;
  useEffect(() => {
    if (modifierName === undefined || !modifierType || !onToggleSyncDataPoints)
      return;
    onToggleSyncDataPoints(modifierName, modifierType, true);
    return () => onToggleSyncDataPoints(modifierName, modifierType, false);
  }, [modifierName, modifierType, onToggleSyncDataPoints]);

  useEffect(() => {
    if (plotConfig?.data1D && !graph) {
      const g = new Dygraph(graphId, plotConfig.data1D.data, {
        labels: plotConfig.data1D.labels,
        xlabel: plotConfig.xLabel,
        ylabel: plotConfig.yLabel,
        title: plotConfig.name,
        width: graphWidth - 50, // Extra 50 is padding for the figure
        height: graphHeight,
        legend: "always",
        // Dark theme styling
        colors: [
          "#40a9ff",
          "#52c41a",
          "#f5222d",
          "#fa8c16",
          "#13c2c2",
          "#eb2f96",
          "#722ed1",
        ],
        legendFormatter,
      });
      setGraph(g);
    }
  }, [plotConfig, graph, graphHeight, graphWidth, graphId]);

  useEffect(() => {
    if (!graph) {
      return;
    }
    return () => {
      graph.destroy();
    };
  }, [graph]);

  useEffect(() => {
    if (graph && plotConfig?.data1D) {
      graph.updateOptions({ file: plotConfig.data1D.data });
    }
  }, [graph, plotConfig, timesteps]);

  return (
    <>
      <div id={graphId} />
      {!graph && placeholder}
    </>
  );
};

/** Sanitize a plot name into a safe CSV filename. */
export function figureCsvFilename(name: string): string {
  return `${name.replace(/[\s/\\?%*:"|<>]/g, "-")}.csv`;
}

type FigureProps = {
  onClose: () => void;
  onToggleSyncDataPoints?: (
    name: string,
    type: "compute" | "fix" | "variable",
    value: boolean,
  ) => void;
} & FigureSourceProps;

const Figure = ({
  modifier,
  modifierType,
  plotData,
  onClose,
  onToggleSyncDataPoints,
}: FigureProps) => {
  // Subscribe to synced timesteps so the Export CSV button appears as soon
  // as the (in-place mutated) modifier grows its data1D series.
  useStoreState((state) => state.simulationStatus.timesteps);
  const width = defaultFigureWidth();
  const source = modifier || plotData;

  const handleExportCsv = () => {
    if (source.data1D) {
      exportPlotDataToCsv(source.data1D, figureCsvFilename(source.name));
    }
  };

  return (
    <Modal open width={width} footer={null} onCancel={onClose}>
      {source.data1D && (
        <Button
          type="primary"
          icon={<DownloadOutlined />}
          onClick={handleExportCsv}
          style={{ marginBottom: 16 }}
        >
          Export CSV
        </Button>
      )}
      {modifier ? (
        <FigureGraph
          modifier={modifier}
          modifierType={modifierType}
          onToggleSyncDataPoints={onToggleSyncDataPoints}
          placeholder={<Empty />}
        />
      ) : (
        <FigureGraph plotData={plotData} placeholder={<Empty />} />
      )}
    </Modal>
  );
};
export default Figure;
