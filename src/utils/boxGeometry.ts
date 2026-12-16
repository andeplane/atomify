import * as THREE from "three";

// Constants for box geometry rendering
const RADIUS_SCALE_FACTOR = 0.0015;
const MIN_RADIUS = 0.1;
const CYLINDER_RADIAL_SEGMENTS = 8;
const ZERO_LENGTH_THRESHOLD = 1e-4;
const MIN_NORMALIZED_LENGTH = 0.001;
const OFF_AXIS_TOLERANCE = 1e-6;
const BASIS_SIZE = 3;
const EDGE_COLOR = 0xffffff;

/**
 * Extracts the three basis vectors from a LAMMPS cell matrix.
 * LAMMPS stores vectors as rows, but extractBasis gets columns, so we transpose first.
 *
 * @param cellMatrix - THREE.Matrix3 where rows represent the a, b, c vectors (LAMMPS convention)
 * @returns Object containing the three basis vectors { a, b, c }
 */
export function extractBasisVectors(cellMatrix: THREE.Matrix3): {
  a: THREE.Vector3;
  b: THREE.Vector3;
  c: THREE.Vector3;
} {
  // LAMMPS stores vectors as rows, but extractBasis gets columns - transpose first
  const transposed = cellMatrix.clone().transpose();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  transposed.extractBasis(a, b, c);

  return { a, b, c };
}

/**
 * Calculates an appropriate radius for box wireframe edges based on the cell matrix.
 * Uses RADIUS_SCALE_FACTOR of the average basis vector length, with a minimum of MIN_RADIUS.
 *
 * @param cellMatrix - THREE.Matrix3 where rows represent the a, b, c vectors (LAMMPS convention)
 * @returns Calculated radius for wireframe edges
 */
export function calculateBoxRadius(cellMatrix: THREE.Matrix3): number {
  const { a, b, c } = extractBasisVectors(cellMatrix);

  const avgLength = (a.length() + b.length() + c.length()) / BASIS_SIZE;
  return Math.max(avgLength * RADIUS_SCALE_FACTOR, MIN_RADIUS);
}

/** Wind each face in the same order so corresponding corners share an edge. */
function boxFaces(cellMatrix: THREE.Matrix3, origin: THREE.Vector3) {
  const { a, b, c } = extractBasisVectors(cellMatrix);
  const bottom = [
    origin.clone(),
    origin.clone().add(a),
    origin.clone().add(a).add(b),
    origin.clone().add(b),
  ];
  const top = bottom.map((corner) => corner.clone().add(c));
  return { bottom, top };
}

function boxEdge(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.MeshBasicMaterial,
) {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  if (length < ZERO_LENGTH_THRESHOLD) return;
  const axis = direction.normalize();
  if (
    !axis.toArray().every(Number.isFinite) ||
    axis.length() < MIN_NORMALIZED_LENGTH
  )
    return;

  const geometry = new THREE.CylinderGeometry(
    radius,
    radius,
    length,
    CYLINDER_RADIAL_SEGMENTS,
  );
  const cylinder = new THREE.Mesh(geometry, material);
  cylinder.position.addVectors(start, end).divideScalar(2);
  cylinder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  if (!cylinder.quaternion.toArray().every(Number.isFinite))
    cylinder.quaternion.identity();
  return cylinder;
}

/**
 * Creates a Group of cylinders for a parallelepiped wireframe from a cell matrix and origin.
 * Handles both orthogonal and triclinic (non-orthogonal) simulation boxes.
 * Uses cylinders instead of lines to ensure proper thickness across all systems.
 *
 * @param cellMatrix - THREE.Matrix3 where rows represent the a, b, c vectors (LAMMPS convention)
 * @param origin - THREE.Vector3 representing the origin point
 * @param radius - Radius of the cylinder edges (default: MIN_RADIUS)
 * @returns THREE.Group containing cylinder meshes for each edge
 */
export function createBoxGeometry(
  cellMatrix: THREE.Matrix3,
  origin: THREE.Vector3,
  radius: number = MIN_RADIUS,
): THREE.Group {
  const { bottom, top } = boxFaces(cellMatrix, origin);
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: EDGE_COLOR });
  function addEdge(start: THREE.Vector3, end: THREE.Vector3) {
    const edge = boxEdge(start, end, radius, material);
    if (edge) group.add(edge);
  }

  for (const face of [bottom, top]) {
    face.forEach((start, index) =>
      addEdge(start, face[(index + 1) % face.length]),
    );
  }
  bottom.forEach((start, index) => addEdge(start, top[index]));
  return group;
}

/**
 * Calculates the axis-aligned bounding box (AABB) of a simulation box parallelepiped.
 * Handles both orthogonal and triclinic (non-orthogonal) simulation boxes.
 *
 * @param cellMatrix - THREE.Matrix3 where rows represent the a, b, c vectors (LAMMPS convention)
 * @param origin - THREE.Vector3 representing the origin point
 * @returns THREE.Box3 representing the axis-aligned bounding box
 */
export function getSimulationBoxBounds(
  cellMatrix: THREE.Matrix3,
  origin: THREE.Vector3,
): THREE.Box3 {
  const { bottom, top } = boxFaces(cellMatrix, origin);
  return new THREE.Box3().setFromPoints([...bottom, ...top]);
}

/**
 * Detects if a simulation box is triclinic (non-orthogonal) by checking the cell matrix.
 * A triclinic box has non-zero off-diagonal elements in the matrix.
 *
 * @param cellMatrix - THREE.Matrix3 representing the simulation box
 * @returns true if the box is triclinic, false if orthogonal
 */
export function isTriclinicBox(cellMatrix: THREE.Matrix3): boolean {
  const { a, b, c } = extractBasisVectors(cellMatrix);

  return [a.y, a.z, b.x, b.z, c.x, c.y].some(
    (component) => Math.abs(component) > OFF_AXIS_TOLERANCE,
  );
}

/**
 * Checks if the simulation box is orthogonal.
 *
 * @param cellMatrix - THREE.Matrix3 representing the simulation box
 * @returns true if the box is orthogonal, false otherwise
 */
export function isOrthogonalBox(cellMatrix: THREE.Matrix3): boolean {
  return !isTriclinicBox(cellMatrix);
}
