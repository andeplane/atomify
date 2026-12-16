import Modifier from "./modifier";
import { ModifierInput, ModifierOutput } from "./types";
import { Bonds } from "omovi";
import { replicatePositions } from "./periodicImages";
import {
  BOND_RADIUS_SCALE,
  setInstanceCount,
  XYZ_STRIDE,
} from "../rendering/instanceGeometry";

function ensureBonds(
  output: ModifierOutput,
  capacity: number,
  settings: ModifierInput["renderState"],
) {
  if (output.bonds && output.bonds.capacity >= capacity) return output.bonds;
  output.bonds?.dispose();
  const bonds = new Bonds(capacity);
  bonds.indices.set(Array.from(Array(capacity).keys()));
  bonds.radii.fill(settings.bondRadius * BOND_RADIUS_SCALE);
  output.bonds = bonds;
  return bonds;
}

function syncEndpoints(
  bonds: Bonds,
  frame: ModifierInput["frame"],
  shifts: number[],
  count: number,
) {
  const size = XYZ_STRIDE * frame.bondCount;
  bonds.positions1.set(frame.bondFirst.subarray(0, size));
  bonds.positions2.set(frame.bondSecond.subarray(0, size));
  // Shift both ends by the same image translation as the particles.
  replicatePositions(bonds.positions1, frame.bondCount, shifts);
  replicatePositions(bonds.positions2, frame.bondCount, shifts);
  setInstanceCount(bonds, count);
  bonds.markNeedsUpdate();
}

class SyncBondsModifier extends Modifier {
  run = (input: ModifierInput, output: ModifierOutput) => {
    if (!this.active) return setInstanceCount(output.bonds, 0);

    const shifts = output.imageShifts ?? [0, 0, 0];
    const count = input.frame.bondCount * (shifts.length / XYZ_STRIDE);
    const bonds = ensureBonds(output, count, input.renderState);
    if (!input.frame.bondCount) {
      setInstanceCount(bonds, 0);
      return bonds;
    }

    syncEndpoints(bonds, input.frame, shifts, count);
  };
}

export default SyncBondsModifier;
