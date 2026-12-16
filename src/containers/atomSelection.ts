/** A plain click selects one atom, or clears the sole selection. Shift toggles membership. */
export function selectionAfterClick(
  previous: ReadonlySet<number>,
  { particleIndex, shiftKey }: { particleIndex: number; shiftKey?: boolean },
) {
  const selected = previous.has(particleIndex);
  if (!shiftKey) {
    return selected && previous.size === 1
      ? new Set<number>()
      : new Set([particleIndex]);
  }
  const next = new Set(previous);
  if (selected) next.delete(particleIndex);
  else next.add(particleIndex);
  return next;
}
