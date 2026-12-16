/**
 * Run orchestration: the run queue (single runs and sweeps), run deletion,
 * and the executor that claims a run directory with its snapshot and initial
 * run.json, hands the run to the run pipeline (engine/RunController.ts),
 * keeps the resident run a continuation needs, and advances the queue.
 */

import { thunk, type Actions, type State } from "easy-peasy";
import type { StoreModel } from "../model";
import { createStoreRunHost } from "../runHost";
import {
  RunController,
  storageFullNotice,
  type RunOutcome,
} from "../../engine/RunController";
import { RUNS_DIR } from "../../storage";
import { completedSimulation, prepareRun } from "./runSnapshot";
import type { LammpsWeb } from "../../types";
import { track } from "../../utils/metrics";
import { storageFor } from "./helpers";
import type { ProjectsModel, RunRequest, StoreInjections } from "./types";

const SWEEP_ID_RADIX = 36;
const SWEEP_ID_LENGTH = 6;

function trackSweep(requests: Pick<RunRequest, "vars">[]) {
  if (requests.length < 2) return;
  const token = Math.random()
    .toString(SWEEP_ID_RADIX)
    .slice(2, 2 + SWEEP_ID_LENGTH);
  // varCount = variables actually swept (taking >1 distinct value).
  const values = new Map<string, Set<number>>();
  for (const request of requests) {
    for (const [name, value] of Object.entries(request.vars)) {
      const set = values.get(name) ?? new Set<number>();
      set.add(value);
      values.set(name, set);
    }
  }
  track("Sweep.Create", {
    varCount: [...values.values()].filter((set) => set.size > 1).length,
    runCount: requests.length,
  });
  return `sweep-${token}`;
}

interface FinishedRun {
  outcome: RunOutcome;
  request: RunRequest;
  projectName: string;
  copied: string[];
  lammps: LammpsWeb;
}

async function finishRun(
  actions: Actions<ProjectsModel>,
  getState: () => State<ProjectsModel>,
  { outcome, request, projectName, copied, lammps }: FinishedRun,
) {
  const { storageFull, workdirId, meta: runMeta } = outcome;

  const runId = runMeta.id;
  track("Run.Finish", {
    status: runMeta.status,
    wallSeconds: runMeta.stats?.wallSeconds,
    timesteps: runMeta.stats?.timesteps,
    exampleId: request.exampleId,
  });

  if (completedSimulation(runMeta) && lammps.getNumAtoms() > 0) {
    actions.setResidentRun({
      dirName: request.dirName,
      runId,
      quick: request.quick,
      workdirId,
      inputFiles: copied,
    });
  }
  actions.setActiveRun(undefined);
  await actions.refreshActive();
  const state = getState();
  if (storageFull) {
    // Queued sweep runs would hit the same wall; stop them here.
    actions.setRunQueue([]);
    actions.setNotice(storageFullNotice({ runId, projectName }));
  } else if (state.screen.name !== "project" || state.screen.runId !== runId) {
    actions.setNotice(
      `Run #${runId.replace(/^run-0*/, "")} ${runMeta.status}.`,
    );
  }
}

interface RunHelpers {
  injections: StoreInjections;
  getState: () => State<ProjectsModel>;
  getStoreState: () => State<StoreModel>;
  getStoreActions: () => Actions<StoreModel>;
}

function claimRun(actions: Actions<ProjectsModel>, helpers: RunHelpers) {
  const { getState, injections } = helpers;
  if (getState().activeRun) {
    return;
  }
  const request = getState().runQueue[0];
  if (!request) {
    return;
  }
  actions.shiftRunQueue();
  // Claim the executor slot SYNCHRONOUSLY (no await since the guard above):
  // a concurrent executeNextRun (double-click Run, queue advance racing a
  // new startRuns) must see activeRun set, or two engines' worth of state
  // fight over one wasm instance and one run-NNN id.
  actions.setActiveRun({
    dirName: request.dirName,
    runId: "pending",
    quick: request.quick,
  });

  const storage = storageFor(injections, request.quick);
  const lammps = injections.engine.lammps;
  if (!lammps) {
    actions.setNotice("The simulation engine is still loading.");
    actions.setRunQueue([]);
    actions.setActiveRun(undefined);
    return;
  }

  return { storage, lammps, request };
}

async function executeRun(
  actions: Actions<ProjectsModel>,
  { getState, getStoreState, getStoreActions, injections }: RunHelpers,
  { storage, lammps, request }: NonNullable<ReturnType<typeof claimRun>>,
) {
  const prepared = await prepareRun(actions, {
    request,
    storage,
    lammps,
    resident: getState().residentRun,
    loadedWorkdir: (getStoreState() as State<StoreModel>).simulation
      .loadedWorkdir,
  });
  if (!prepared) return;
  const { meta, copied, continuation } = prepared;
  const runId = meta.id;
  track("Run.Start", {
    origin: request.sweepId ? "sweep" : (request.origin ?? "button"),
    kokkos: request.useKokkos,
    hasVars: Object.keys(request.vars).length > 0,
    exampleId: request.exampleId,
  });
  actions.setScreen({
    name: "project",
    dirName: request.dirName,
    tab: "runs",
    runId,
  });
  await actions.refreshActive();

  // Everything from loading the snapshot into the engine to the final
  // run.json and frame.png is the run pipeline's (RunController).
  const projectName =
    getState().projects.find((p) => p.dirName === request.dirName)
      ?.displayName ?? request.dirName;
  const outcome = await new RunController(
    lammps,
    createStoreRunHost(getStoreState, getStoreActions, injections.engine),
  ).execute({
    storage,
    dirName: request.dirName,
    meta,
    useKokkos: request.useKokkos,
    continuation,
    exampleId: request.exampleId,
    projectName,
  });
  await finishRun(actions, getState, {
    outcome,
    request,
    projectName,
    copied,
    lammps,
  });
  if ((getStoreState() as State<StoreModel>).simulation.running) {
    // Defensive: the store still reports a run after the pipeline settled.
    return;
  }
  // Advance the sweep queue.
  await actions.executeNextRun();
}

export const runThunks: Pick<
  ProjectsModel,
  "startRuns" | "cancelQueuedRuns" | "deleteRun" | "executeNextRun"
> = {
  startRuns: thunk(async (actions, requests, { getState }) => {
    const active = getState().active;
    if (!active || requests.length === 0) {
      return;
    }
    const sweepId = trackSweep(requests);
    const queue: RunRequest[] = requests.map((request) => ({
      ...request,
      dirName: active.meta.dirName,
      quick: active.quick,
      sweepId,
      exampleId:
        active.meta.source?.type === "example"
          ? active.meta.source.exampleId
          : undefined,
    }));
    actions.setRunQueue([...getState().runQueue, ...queue]);
    await actions.executeNextRun();
  }),

  cancelQueuedRuns: thunk((actions) => {
    actions.setRunQueue([]);
  }),

  deleteRun: thunk(async (actions, runId, { getState, injections }) => {
    const active = getState().active;
    if (!active) {
      return;
    }
    const activeRun = getState().activeRun;
    if (activeRun && activeRun.runId === runId) {
      actions.setNotice("This run is in progress — stop it first.");
      return;
    }
    await storageFor(injections, active.quick).remove(
      active.meta.dirName,
      `${RUNS_DIR}/${runId}`,
    );
    await actions.refreshActive();
  }),

  executeNextRun: thunk(async (actions, _, helpers) => {
    const claim = claimRun(actions, helpers);
    if (!claim) return;
    await executeRun(actions, helpers, claim);
  }),
};
