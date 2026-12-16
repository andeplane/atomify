import { describe, expect, it } from "vitest";
import { selectionAfterClick } from "./atomSelection";

describe("viewport atom selection", () => {
  it.each([
    { before: [], shiftKey: false, after: [1] },
    { before: [1], shiftKey: false, after: [] },
    { before: [0, 1], shiftKey: false, after: [1] },
    { before: [0], shiftKey: true, after: [0, 1] },
    { before: [0, 1], shiftKey: true, after: [0] },
  ])(
    "updates $before to $after with shift=$shiftKey",
    ({ before, shiftKey, after }) => {
      const previous = new Set(before);
      const next = selectionAfterClick(previous, {
        particleIndex: 1,
        shiftKey,
      });
      expect([...next]).toEqual(after);
      expect([...previous]).toEqual(before);
    },
  );
});
