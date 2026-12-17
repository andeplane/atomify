import { describe, it, expect } from "vitest";
import {
  measurementsFor,
  recordMeasurements,
  type AtomData,
} from "./atomMeasurements";

describe("selected atom measurements", () => {
  const origin: AtomData = { atomId: 2, position: [0, 0, 0] };
  const right: AtomData = { atomId: 1, position: [1, 0, 0] };
  const up: AtomData = { atomId: 0, position: [0, 1, 0] };
  const RIGHT_ANGLE = 90;

  it("tracks three distances and the angle at each vertex independent of selection order", () => {
    const first = recordMeasurements({}, [origin, right, up], 1);
    const next = recordMeasurements(first, [up, origin, right], 2);
    expect(Object.keys(next).sort()).toEqual([
      "angle-0-1-2",
      "angle-0-2-1",
      "angle-1-0-2",
      "distance-0-1",
      "distance-0-2",
      "distance-1-2",
    ]);
    expect(next["angle-0-2-1"].data).toEqual([
      [1, RIGHT_ANGLE],
      [2, RIGHT_ANGLE],
    ]);
    expect(next["angle-1-0-2"].data[0][1]).toBeCloseTo(RIGHT_ANGLE / 2);
    expect(next["angle-0-1-2"].data[1][1]).toBeCloseTo(RIGHT_ANGLE / 2);
    expect(next["distance-0-1"].data).toEqual([
      [1, Math.SQRT2],
      [2, Math.SQRT2],
    ]);
    expect(first["distance-0-1"].data).toHaveLength(1);
  });

  it("shows pairs in selection order while linking to the same plots after reordering", () => {
    const atoms = [origin, right, up];
    const { distances, angles } = measurementsFor(atoms);
    expect(
      distances.map(({ left, right, plotKey }) => [left, right, plotKey]),
    ).toEqual([
      [2, 1, "distance-1-2"],
      [1, 0, "distance-0-1"],
      [2, 0, "distance-0-2"],
    ]);
    expect(
      angles.map(({ left, vertex, right, plotKey }) => [
        left,
        vertex,
        right,
        plotKey,
      ]),
    ).toEqual([
      [1, 2, 0, "angle-0-2-1"],
      [2, 1, 0, "angle-0-1-2"],
      [2, 0, 1, "angle-1-0-2"],
    ]);
    const history = recordMeasurements({}, [up, origin, right], 3);
    for (const { plotKey, value } of [...distances, ...angles]) {
      expect(history[plotKey].data[0][1]).toBeCloseTo(value);
    }
  });

  it("records one distance for two atoms and none for a single atom", () => {
    expect(recordMeasurements({}, [origin], 1)).toEqual({});
    expect(recordMeasurements({}, [origin, right], 2)).toEqual({
      "distance-1-2": { data: [[2, 1]], labels: ["Time", "Distance"] },
    });
  });
});
