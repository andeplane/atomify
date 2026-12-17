import type { Data1D } from "../types";

export interface AtomData {
  atomId: number;
  position: [number, number, number];
}

// Calculate distance between two points
export const calculateDistance = (
  p1: [number, number, number],
  p2: [number, number, number],
): number => {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const dz = p2[2] - p1[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

// Calculate angle between three points (angle at p2)
export const calculateAngle = (
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
): number => {
  // Vectors from p2 to p1 and p3
  const v1 = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const v2 = [p3[0] - p2[0], p3[1] - p2[1], p3[2] - p2[2]];

  // Dot product
  const dot = v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2];

  // Magnitudes
  const mag1 = Math.sqrt(v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2]);
  const mag2 = Math.sqrt(v2[0] * v2[0] + v2[1] * v2[1] + v2[2] * v2[2]);

  // Angle in radians, then convert to degrees
  const cosAngle = dot / (mag1 * mag2);
  return Math.acos(Math.max(-1, Math.min(1, cosAngle))) * (180 / Math.PI);
};

// Generate canonical distance key by sorting atom IDs
export const getCanonicalDistanceKey = ([id1, id2]: [
  number,
  number,
]): string => {
  const sorted = [id1, id2].sort((a, b) => a - b);
  return `distance-${sorted[0]}-${sorted[1]}`;
};

// Generate canonical angle key by sorting non-vertex atom IDs
export const getCanonicalAngleKey = (
  vertexId: number,
  [id1, id2]: [number, number],
): string => {
  const otherIds = [id1, id2].sort((a, b) => a - b);
  return `angle-${otherIds[0]}-${vertexId}-${otherIds[1]}`;
};

export interface TimeSeriesData {
  [key: string]: Data1D;
}

// Helper function to update time series data
const updateTimeSeries = (
  updated: TimeSeriesData,
  key: string,
  value: number,
  labels: [string, string],
  timestep: number,
) => {
  const existing = updated[key] || { data: [], labels };
  updated[key] = {
    ...existing,
    data: [...existing.data, [timestep, value]],
  };
};

function distance(left: AtomData, right: AtomData) {
  return {
    left: left.atomId,
    right: right.atomId,
    plotKey: getCanonicalDistanceKey([left.atomId, right.atomId]),
    value: calculateDistance(left.position, right.position),
  };
}

function angle(vertex: AtomData, left: AtomData, right: AtomData) {
  return {
    left: left.atomId,
    vertex: vertex.atomId,
    right: right.atomId,
    plotKey: getCanonicalAngleKey(vertex.atomId, [left.atomId, right.atomId]),
    value: calculateAngle(left.position, vertex.position, right.position),
  };
}

/** Keep the selection order for labels, and use canonical IDs for the corresponding plot history. */
export function measurementsFor(atoms: AtomData[]) {
  const [a, b, c] = atoms;
  if (!a || !b) return { distances: [], angles: [] };
  const distances = [distance(a, b)];
  if (!c) return { distances, angles: [] };
  distances.push(distance(b, c), distance(a, c));
  return {
    distances,
    angles: [angle(a, b, c), angle(b, a, c), angle(c, a, b)],
  };
}

/** Append each pair once and record the angle at each vertex of a triple. */
export function recordMeasurements(
  previous: TimeSeriesData,
  atoms: AtomData[],
  timestep: number,
) {
  const { distances, angles } = measurementsFor(atoms);
  if (!distances.length) return previous;
  const updated = { ...previous };
  for (const { plotKey, value } of distances) {
    updateTimeSeries(updated, plotKey, value, ["Time", "Distance"], timestep);
  }
  for (const { plotKey, value } of angles) {
    updateTimeSeries(updated, plotKey, value, ["Time", "Angle"], timestep);
  }
  return updated;
}
