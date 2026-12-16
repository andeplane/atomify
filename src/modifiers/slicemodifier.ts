import type { Particles, Bonds } from "omovi";
import { XYZ_STRIDE, BOND_RADIUS_SCALE } from "../rendering/instanceGeometry";
import { setHiddenParticles } from "../rendering/particleAttributes";
import Modifier, { ModifierProps } from "./modifier";
import { ModifierInput, ModifierOutput } from "./types";

export type SliceAxis = "x" | "y" | "z" | "custom";
export type Vector3Tuple = [number, number, number];

export type Slab = {
  /** Unit plane normal. */
  normal: Vector3Tuple;
  /** Slab center, as a distance along the normal from the origin. */
  position: number;
  width: number;
  /** Show atoms outside the slab instead of inside. */
  invert: boolean;
};

const AXIS_NORMALS: Record<Exclude<SliceAxis, "custom">, Vector3Tuple> = {
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
};

/** Unit normal for an axis, or undefined for a zero custom vector. */
export function sliceNormal(
  axis: SliceAxis,
  custom: Vector3Tuple,
): Vector3Tuple | undefined {
  if (axis !== "custom") return AXIS_NORMALS[axis];
  const length = Math.hypot(custom[0], custom[1], custom[2]);
  if (!(length > 0) || !Number.isFinite(length)) return undefined;
  return [custom[0] / length, custom[1] / length, custom[2] / length];
}

/** Read directly from a packed XYZ buffer without allocating a vector for each endpoint. */
export function isInSlab(
  positions: ArrayLike<number>,
  index: number,
  slab: Slab,
) {
  const offset = index * XYZ_STRIDE;
  const x = positions[offset];
  const y = positions[offset + 1];
  const z = positions[offset + 2];
  const [nx, ny, nz] = slab.normal;
  const inside =
    Math.abs(x * nx + y * ny + z * nz - slab.position) <= slab.width / 2;
  return inside !== slab.invert;
}

/**
 * Flag every point outside the slab: `hidden[i] = 1` for point i of the
 * packed xyz `positions`. Returns how many points are hidden.
 */
export function computeSlabMask(
  positions: Float32Array,
  count: number,
  slab: Slab,
  hidden: Uint8Array,
): number {
  let numHidden = 0;
  for (let i = 0; i < count; i++) {
    const hide = isInSlab(positions, i, slab) ? 0 : 1;
    hidden[i] = hide;
    numHidden += hide;
  }
  return numHidden;
}

/**
 * Shows only the atoms inside a slab, to see into bulk systems. Visual only:
 * hidden atoms are drawn with zero radius (so they can't be picked either),
 * and bonds with a hidden end get zero radius too. Atom count, IDs and
 * per-atom data stay untouched. Must run after the Particles, Bonds and
 * Colors modifiers, which reset styles and bond data every frame.
 */
class SliceModifier extends Modifier {
  public axis: SliceAxis = "z";
  public customNormal: Vector3Tuple = [1, 1, 1];
  public position = 0;
  public width = 0;
  public invert = false;

  private hidden = new Uint8Array(0);
  private particlesHidden = false;
  private bondsHidden = false;

  constructor({ name, active }: ModifierProps) {
    super({ name, active });
  }

  getSlab = (): Slab | undefined => {
    const normal = sliceNormal(this.axis, this.customNormal);
    if (!normal) return undefined;
    return {
      normal,
      position: this.position,
      width: this.width,
      invert: this.invert,
    };
  };

  private restore(input: ModifierInput, output: ModifierOutput) {
    if (this.particlesHidden && output.particles) {
      setHiddenParticles(
        input.renderState.visualizer,
        output.particles,
        undefined,
      );
    }
    if (this.bondsHidden && output.bonds) {
      output.bonds.radii.fill(BOND_RADIUS_SCALE * input.renderState.bondRadius);
      output.bonds.markNeedsUpdate();
    }
    this.particlesHidden = false;
    this.bondsHidden = false;
  }

  private sliceParticles(
    input: ModifierInput,
    particles: Particles,
    slab: Slab,
  ) {
    if (this.hidden.length < particles.capacity) {
      this.hidden = new Uint8Array(particles.capacity);
    }
    computeSlabMask(particles.positions, particles.count, slab, this.hidden);
    setHiddenParticles(input.renderState.visualizer, particles, this.hidden);
    this.particlesHidden = true;
  }

  private sliceBonds(input: ModifierInput, bonds: Bonds, slab: Slab) {
    const defaultBondRadius = BOND_RADIUS_SCALE * input.renderState.bondRadius;
    for (let i = 0; i < bonds.count; i++) {
      const visible =
        isInSlab(bonds.positions1, i, slab) &&
        isInSlab(bonds.positions2, i, slab);
      bonds.radii[i] = visible ? defaultBondRadius : 0;
    }
    bonds.markNeedsUpdate();
    this.bondsHidden = true;
  }

  run = (input: ModifierInput, output: ModifierOutput) => {
    const slab = this.active ? this.getSlab() : undefined;
    if (!slab) return this.restore(input, output);
    if (output.particles) this.sliceParticles(input, output.particles, slab);
    if (output.bonds && output.bonds.count > 0)
      this.sliceBonds(input, output.bonds, slab);
  };
}

export default SliceModifier;
