import type { LMPModifier, ModifierData, Data1D } from "../types";

type ModifierKey = "lmpCompute" | "lmpFix" | "lmpVariable";

/**
 * Builds the initial ModifierData entry for a newly discovered
 * compute/fix/variable, reading its static properties once.
 */
export function createModifierEntry<K extends ModifierKey>(
  lmp: LMPModifier,
  key: K,
): ModifierData<K> {
  return {
    name: lmp.getName(),
    type: lmp.getType(),
    isPerAtom: lmp.getIsPerAtom(),
    xLabel: lmp.getXLabel(),
    yLabel: lmp.getYLabel(),
    hasScalarData: lmp.hasScalarData(),
    clearPerSync: lmp.getClearPerSync(),
    scalarValue: 0,
    syncDataPoints: false,
    hasData1D: false,
    [key]: lmp,
  } as unknown as ModifierData<K>;
}

/**
 * Refreshes an existing ModifierData entry from its LMPModifier (a view over
 * the latest engine frame) and, when requested, copies new 1D data points
 * into entry.data1D. Shared by SyncComputesModifier / SyncFixesModifier /
 * SyncVariablesModifier, which differ only in which LAMMPS accessors they
 * call before/around this.
 */
export function syncModifierEntry<K extends ModifierKey>(
  entry: ModifierData<K>,
  key: K,
  everything: boolean,
  options: { refreshHasScalarData?: boolean } = {},
): void {
  const lmp = entry[key] as LMPModifier;
  entry.xLabel = lmp.getXLabel();
  entry.yLabel = lmp.getYLabel();
  entry.scalarValue = lmp.getScalarValue();
  if (options.refreshHasScalarData) {
    entry.hasScalarData = lmp.hasScalarData();
  }

  const series = lmp.getData1D();
  entry.hasData1D = series.length > 0;

  if (series.length === 0) {
    return;
  }

  entry.clearPerSync = lmp.getClearPerSync();
  if (entry.data1D == null) {
    entry.data1D = {
      data: [],
      labels: [],
    };
  }

  if (!(everything || entry.syncDataPoints)) {
    return;
  }

  // Data points is only for plotting figures
  if (entry.clearPerSync) {
    // For histograms (compute rdf etc) we don't have time as x axis, so we clear every time
    entry.data1D.data = [];
  }

  appendSeries(entry.data1D, series);
}

function appendSeries(
  { data, labels }: Data1D,
  series: ReturnType<LMPModifier["getData1D"]>,
) {
  // The engine supplies full series. Append only the data since the previous snapshot.
  const firstNew = data.length;
  if (!labels.length) labels.push("x");
  for (const [column, { label, x, y }] of series.entries()) {
    if (labels.length === column + 1) labels.push(label);
    for (let row = firstNew; row < x.length; row++) {
      if (column === 0) data.push([x[row]]);
      data[row].push(y[row]);
    }
  }
}
