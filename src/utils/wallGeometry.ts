import * as THREE from "three";
import { Wall } from "../types";
import { getSimulationBoxBounds, isTriclinicBox } from "./boxGeometry";

// Constants for wall rendering
const DIMENSION_3D = 3;
const WALL_OPACITY = 0.04;
const WALL_COLOR = 0xcccccc; // Light gray/white
const MIN_THICKNESS_2D = 0.1; // Minimum thickness for 2D walls (along z-axis for visibility)

/**
 * Creates a mesh for a single wall in 3D or 2D.
 *
 * @param wall - Wall data (which face, position, etc.)
 * @param cellMatrix - THREE.Matrix3 representing the simulation box
 * @param origin - THREE.Vector3 representing the box origin
 * @param dimension - 2 or 3 (LAMMPS dimension)
 * @returns THREE.Mesh for the wall
 */
export function createWallMesh(
  wall: Wall,
  cellMatrix: THREE.Matrix3,
  origin: THREE.Vector3,
  dimension: number,
): THREE.Mesh {
  const bounds = getSimulationBoxBounds(cellMatrix, origin);
  const size = bounds.getSize(new THREE.Vector3());
  const position = bounds.min.clone().addScaledVector(size, 1 / 2);
  // Faces come in low/high pairs along X, Y and Z, respectively.
  const axis = Math.floor(wall.which / 2);
  position.setComponent(axis, wall.position);
  const depth = dimension === 2 ? MIN_THICKNESS_2D : size.z;
  const geometry = new THREE.PlaneGeometry(
    axis === 0 ? size.y : size.x,
    axis === 2 ? size.y : depth,
  );

  const material = new THREE.MeshBasicMaterial({
    color: WALL_COLOR,
    transparent: true,
    opacity: WALL_OPACITY,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);

  if (dimension === DIMENSION_3D) {
    // PlaneGeometry starts facing +Z. Orient each wall inward.
    const inward = new THREE.Vector3().setComponent(
      axis,
      wall.which % 2 === 0 ? 1 : -1,
    );
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), inward);
  } else if (dimension === 2) {
    if (axis === 0) mesh.rotation.y = Math.PI / 2;
    if (axis === 1) mesh.rotation.x = -Math.PI / 2;
  }
  return mesh;
}

/**
 * Creates a group containing meshes for all walls.
 *
 * Note: Walls are not rendered for triclinic boxes because fix wall uses
 * axis-aligned planes which don't align with triclinic box faces.
 *
 * @param walls - Array of wall data
 * @param cellMatrix - THREE.Matrix3 representing the simulation box
 * @param origin - THREE.Vector3 representing the box origin
 * @param dimension - 2 or 3 (LAMMPS dimension)
 * @returns THREE.Group containing all wall meshes (empty for triclinic boxes)
 */
export function createWallGroup(
  walls: Wall[],
  cellMatrix: THREE.Matrix3,
  origin: THREE.Vector3,
  dimension: number,
): THREE.Group {
  const group = new THREE.Group();

  // Skip wall rendering for 2D - the box boundary already provides visual feedback
  if (dimension === 2) {
    return group; // Return empty group
  }

  // Skip wall rendering for triclinic boxes
  // fix wall uses axis-aligned planes which don't work correctly with triclinic boxes
  if (isTriclinicBox(cellMatrix)) {
    return group; // Return empty group
  }

  for (const wall of walls) {
    const mesh = createWallMesh(wall, cellMatrix, origin, dimension);
    group.add(mesh);
  }

  return group;
}
