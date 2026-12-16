/** Convert byte offsets in LAMMPS snapshots to element offsets in heap views.
 * The returned subarray borrows the heap. Copy before the next native call
 * (which can resize the heap) or before transferring across the worker boundary.
 */
export function heapView<T>(
  heap: { BYTES_PER_ELEMENT: number; subarray(start: number, end: number): T },
  { ptr }: { ptr: number },
  length: number,
) {
  const start = ptr / heap.BYTES_PER_ELEMENT;
  return heap.subarray(start, start + length);
}

/** The embedding always stores XYZ triples, including for a 2D simulation. */
export const XYZ_COMPONENTS = 3;
export const BOX_MATRIX_ELEMENTS = XYZ_COMPONENTS * XYZ_COMPONENTS;
