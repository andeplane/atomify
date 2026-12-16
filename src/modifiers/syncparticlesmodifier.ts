import { syncParticleAttributes } from "../rendering/particleAttributes";
import { setInstanceCount, XYZ_STRIDE } from "../rendering/instanceGeometry";
import Modifier from "./modifier";
import { ModifierInput, ModifierOutput } from "./types";
import { Particles } from "omovi";
import type { EngineFrame } from "../wasm/engineFrame";
import {
  clampImageCounts,
  ImageCounts,
  imageShifts,
  replicatePositions,
  replicateValues,
} from "./periodicImages";

function ensureParticles(output: ModifierOutput, count: number) {
  const existing = output.particles;
  if (existing && existing.capacity >= count) {
    if (existing.count !== count) output.colorsDirty = true;
    return existing;
  }
  const capacity = existing ? Math.max(count, 2 * existing.capacity) : count;
  existing?.dispose();
  output.particles = new Particles(capacity);
  output.colorsDirty = true;
  return output.particles;
}

/** IDs are persistent LAMMPS atom tags. Image copies share their source ID
 * even when LAMMPS changes the order of the atoms between timesteps. */
function copyParticleData(
  particles: Particles,
  frame: EngineFrame,
  shifts: number[],
) {
  const { count } = frame;
  const numImages = shifts.length / XYZ_STRIDE;
  particles.positions.set(frame.positions.subarray(0, XYZ_STRIDE * count));
  particles.types.set(frame.types.subarray(0, count));
  particles.indices.set(frame.ids.subarray(0, count));
  if (numImages <= 1) return;
  replicatePositions(particles.positions, count, shifts);
  const blocks = { count, numImages };
  replicateValues(particles.types, blocks);
  replicateValues(particles.indices, blocks);
}

function syncAttributes(
  { frame, renderState }: ModifierInput,
  particles: Particles,
) {
  syncParticleAttributes(renderState?.visualizer, particles);
  // Only positions and IDs stream every frame. Style attributes mark
  // themselves dirty when styles or the ID-to-instance mapping change.
  const geometry = particles.geometry;
  if (geometry) {
    geometry.getAttribute("particlePosition").needsUpdate = true;
    geometry.getAttribute("particleIndex").needsUpdate = true;
  }
  if (!frame.radii || !renderState.visualizer) return;
  for (let i = 0; i < frame.count; i++) {
    renderState.visualizer.setRadius(
      frame.ids[i],
      frame.radii[i] * renderState.particleRadius,
    );
  }
}

class SyncParticlesModifier extends Modifier {
  /** Periodic images per axis (visual only); 1×1×1 draws the box once. */
  public periodicImages: ImageCounts = [1, 1, 1];

  run = (
    input: ModifierInput,
    output: ModifierOutput,
    _everything: boolean = false,
  ) => {
    if (!this.active) return setInstanceCount(output.particles, 0);
    const shifts = this.currentImageShifts(input.frame);
    output.imageShifts = shifts;
    const count = input.frame.count * (shifts.length / XYZ_STRIDE);
    const particles = ensureParticles(output, count);
    copyParticleData(particles, input.frame, shifts);
    setInstanceCount(particles, count);
    syncAttributes(input, particles);
  };

  private currentImageShifts(frame: EngineFrame) {
    const counts = clampImageCounts(this.periodicImages, frame.count);
    if (counts[0] * counts[1] * counts[2] === 1) {
      return [0, 0, 0];
    }
    // The frame's row-major cell matrix, whose rows are the box vectors a, b, c.
    return imageShifts(frame.boxMatrix, counts);
  }
}

export default SyncParticlesModifier;
