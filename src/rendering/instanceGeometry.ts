import type { Bonds, Particles } from "omovi";

/** XYZ triples in packed position arrays, including for 2D simulations. */
export const XYZ_STRIDE = 3;
export const BOND_RADIUS_SCALE = 0.25;

/** Keep the renderer and its lazily created mesh in sync. */
export function setInstanceCount(
  instances: Bonds | Particles | undefined,
  count: number,
) {
  if (!instances) return;
  instances.count = count;
  if (instances.mesh) instances.mesh.count = count;
}
