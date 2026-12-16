import * as THREE from "three";

import type { BondDistance } from "../types";

export function* atomifyCommands(script: string) {
  for (const raw of script.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("#/")) yield line.substring(2);
  }
}

function parseCameraVector(line: string, field: "position" | "target") {
  const [command, property, x, y, z, extra] = line.split(/\s+/);
  if (
    command !== "camera" ||
    property !== field ||
    z === undefined ||
    extra !== undefined
  )
    return;
  return new THREE.Vector3(parseFloat(x), parseFloat(y), parseFloat(z));
}

export const parseCameraPosition = (line: string) =>
  parseCameraVector(line, "position");

export const parseCameraTarget = (line: string) =>
  parseCameraVector(line, "target");

/**
 * Parses atom type from Atomify command format: "atom <number> <name>"
 * @param line The command line to parse
 * @returns Object with atomType and atomName, or undefined if parsing fails
 */
export const parseAtomType = (line: string) => {
  const regex = /^atom\s+(\d+)\s*(\w*)$/;
  const matches = line.match(regex);
  if (matches) {
    return {
      atomType: parseInt(matches[1]),
      atomName: matches[2],
    };
  }
};

/**
 * Parses bond from Atomify command format: "bond <type1> <type2> <distance>"
 * @param line The command line to parse
 * @returns Object with atomType1, atomType2, and distance, or undefined if parsing fails
 */
export const parseBond = (line: string): BondDistance | undefined => {
  const regex = /^bond\s+(\d+)\s+(\d+)\s+(\d+\.?\d*)$/;
  const matches = line.match(regex);
  if (matches) {
    const [, first, second, distance] = matches;
    return {
      atomType1: parseInt(first),
      atomType2: parseInt(second),
      distance: parseFloat(distance),
    };
  }
};

/**
 * Parses atom size and color from Atomify command format: "atom <number> <radius> #RRGGBB"
 * @param line The command line to parse
 * @returns Object with atomTypeIndex, radius, and color, or undefined if parsing fails
 */
export const parseAtomSizeAndColor = (line: string) => {
  const regex = /^atom\s+(\d+)\s+(\d+\.?\d*)\s+(#[0-9a-fA-F]{6})$/;
  const matches = line.match(regex);
  if (matches) {
    const [, atomType, radius, color] = matches;
    return {
      atomTypeIndex: parseInt(atomType),
      radius: parseFloat(radius),
      color,
    };
  }
};
