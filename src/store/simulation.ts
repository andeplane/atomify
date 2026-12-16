import { action, Action, thunk, Thunk, Actions } from "easy-peasy";
import { StoreModel } from "./model";
import type { LammpsWeb } from "../types";
import type { StoreInjections } from "./projects";
import { AtomTypes, hexToRgb } from "../utils/atomtypes";
import * as THREE from "three";
import {
  atomifyCommands,
  parseCameraPosition,
  parseCameraTarget,
  parseAtomType,
  parseBond,
  parseAtomSizeAndColor,
} from "../utils/parsers";

// The full console of the active run, outside the store: state.lammpsOutput
// is a DISPLAY buffer capped at the last 2000 lines, but run persistence
// (runs/<id>/log.lammps, engine/RunController.ts) needs the whole log — a
// capped source would silently drop the header and thermo columns of long
// runs.
// Reset with resetLammpsOutput (every run start), appended with every
// addLammpsOutput.
const DISPLAY_LINE_LIMIT = 2000;
let fullLammpsOutput: string[] = [];

/** The uncapped console captured since the last resetLammpsOutput. */
export function getFullLammpsOutput(): readonly string[] {
  return fullLammpsOutput;
}

export interface SimulationModel {
  running: boolean;
  /**
   * Engine workdir (`<dirName>/runs/<runId>`) of the last fresh run: the run
   * whose state the engine holds. Set by the run pipeline (RunController) as
   * it loads a run; a continuation keeps its parent's.
   */
  loadedWorkdir?: string;
  lammpsOutput: string[];
  cameraPosition?: THREE.Vector3;
  cameraTarget?: THREE.Vector3;
  resetLammpsOutput: Action<SimulationModel, void>;
  addLammpsOutput: Action<SimulationModel, string>;
  /**
   * Pause or resume the active run. Run control lives on the engine proxy
   * (LammpsWorkerProxy, in the EngineRegistry); this only forwards to it —
   * read the state back with `lammps.isPaused()`.
   */
  setPaused: Thunk<SimulationModel, boolean, StoreInjections, StoreModel>;
  setCameraPosition: Action<SimulationModel, THREE.Vector3 | undefined>;
  setCameraTarget: Action<SimulationModel, THREE.Vector3 | undefined>;
  setLoadedWorkdir: Action<SimulationModel, string | undefined>;
  setRunning: Action<SimulationModel, boolean>;
  extractAndApplyAtomifyCommands: Thunk<
    SimulationModel,
    string,
    StoreInjections,
    StoreModel
  >;
  lastError?: string;
  lastWarning?: string;
  setLastError: Action<SimulationModel, string | undefined>;
  setLastWarning: Action<SimulationModel, string | undefined>;
}

function applyBond(command: string, lammps: LammpsWeb) {
  const bond = parseBond(command);
  if (bond) {
    lammps.setBondDistance(bond);
    lammps.setBuildNeighborlist(true);
  }
}

function applyCamera(command: string, actions: Actions<SimulationModel>) {
  const position = parseCameraPosition(command);
  if (position) actions.setCameraPosition(position);
  const target = parseCameraTarget(command);
  if (target) actions.setCameraTarget(target);
}

function applyAtomStyle(
  line: string,
  actions: Actions<SimulationModel>,
  render: Actions<StoreModel>["render"],
) {
  const named = parseAtomType(line);
  if (named) {
    const atomType = AtomTypes.find((atom) => atom.fullname === named.atomName);
    if (atomType) {
      render.addParticleStyle({ index: named.atomType, atomType });
    } else {
      actions.setLastWarning(
        `Atom type '${named.atomName}' does not exist. Ignoring setting radius and color.`,
      );
    }
    return;
  }
  const custom = parseAtomSizeAndColor(line);
  if (!custom) return;
  const name = custom.atomTypeIndex.toString();
  render.addParticleStyle({
    index: custom.atomTypeIndex,
    atomType: {
      color: new THREE.Color(...hexToRgb(custom.color)),
      radius: custom.radius,
      shortname: name,
      fullname: name,
    },
  });
}

export const simulationModel: SimulationModel = {
  running: false,
  lammpsOutput: [],
  resetLammpsOutput: action((state) => {
    state.lammpsOutput = [];
    fullLammpsOutput = [];
  }),
  addLammpsOutput: action((state, output: string) => {
    // Display cap only — the uncapped copy feeds run persistence.
    state.lammpsOutput = [...state.lammpsOutput, output].slice(
      -DISPLAY_LINE_LIMIT,
    );
    fullLammpsOutput.push(output);
  }),
  setPaused: thunk((_actions, paused: boolean, { injections }) => {
    injections.engine.lammps?.setPaused(paused);
  }),
  setCameraPosition: action((state, cameraPosition: THREE.Vector3) => {
    state.cameraPosition = cameraPosition;
  }),
  setCameraTarget: action((state, cameraTarget: THREE.Vector3) => {
    state.cameraTarget = cameraTarget;
  }),
  setLoadedWorkdir: action((state, workdirId: string | undefined) => {
    state.loadedWorkdir = workdirId;
  }),
  setRunning: action((state, running: boolean) => {
    state.running = running;
  }),
  extractAndApplyAtomifyCommands: thunk(
    (actions, inputScript: string, { getStoreActions, injections }) => {
      const lammps = injections.engine.lammps;
      if (!lammps) return;
      const { render } = getStoreActions() as Actions<StoreModel>;

      for (const command of atomifyCommands(inputScript)) {
        applyAtomStyle(command, actions, render);
        applyBond(command, lammps);
        applyCamera(command, actions);
      }
    },
  ),
  setLastError: action((state, error: string | undefined) => {
    state.lastError = error;
  }),
  setLastWarning: action((state, warning: string | undefined) => {
    state.lastWarning = warning;
  }),
};
