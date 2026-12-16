/** Real project store and in-memory storage, driven by a controllable engine. */
import { createStore, type Store } from "easy-peasy";
import { storeModel, type StoreModel } from "./model";
import { EngineRegistry } from "../engine/EngineRegistry";
import type { RunRequest, StoreInjections } from "./projects";
import {
  createMemoryProjectStorage,
  PROJECT_META_PATH,
  type ProjectMeta,
  type ProjectStorage,
} from "../storage";
import { emptyEngineFrame } from "../wasm/engineFrame";
import type { LammpsWeb, LMPModifier } from "../types";

export const FAKE_LOG = "fake LAMMPS log output";

interface FakeEngine {
  lammps: LammpsWeb;
  /** Every path passed to runFile, in call order. */
  runFilePaths: string[];
  /** Resolve the oldest pending manual runFile (manual mode only). */
  resolveRun: () => void;
  /** Value returned by getErrorMessage after runFile settles. */
  setErrorMessage: (message: string) => void;
  /** Text of a file the store wrote into the engine FS (throws if absent). */
  readFile: (path: string) => string;
}

interface FakeEngineOptions {
  /** When true, runFile returns a promise resolved via resolveRun(). */
  manual?: boolean;
  /** Files snapshotWorkdir reports (defaults to a log.lammps). */
  outputs?: { path: string; content: string }[];
}

export function createFakeEngine(options: FakeEngineOptions = {}): FakeEngine {
  const outputs = options.outputs ?? [
    { path: "log.lammps", content: FAKE_LOG },
  ];
  const runFilePaths: string[] = [];
  const pendingRuns: (() => void)[] = [];
  // The engine FS as the worker would hold it: only what the store wrote.
  const files = new Map<string, string | Uint8Array>();
  let errorMessage = "";

  const noModifier = (): LMPModifier => {
    throw new Error("LMP modifiers are not exercised by these tests");
  };

  const lammps: LammpsWeb = {
    latestFrame: emptyEngineFrame(),
    setStepListener: () => {},
    getNumAtoms: () => 100,
    setSyncFrequency: () => {},
    setBuildNeighborlist: () => {},
    setBondDistance: () => {},
    clearBondDistances: () => {},
    getIsRunning: () => false,
    getErrorMessage: () => errorMessage,
    getLastCommand: () => "",
    getTimesteps: () => 500,
    getRunTimesteps: () => 0,
    getRunTotalTimesteps: () => 0,
    getTimestepsPerSecond: () => 0,
    getCPURemain: () => 0,
    getWhichFlag: () => 0,
    getCompute: noModifier,
    getComputeNames: () => [],
    getFix: noModifier,
    getFixNames: () => [],
    getVariable: noModifier,
    getVariableNames: () => [],
    snapshotWorkdir: async () => ({
      files: outputs.map((file) => ({
        path: file.path,
        bytes: new TextEncoder().encode(file.content),
      })),
      skipped: [],
    }),
    getMemoryUsage: () => 0,
    getExceptionMessage: (address: number) => `exception at ${address}`,
    writeFile: (path, data) => {
      files.set(path, data);
    },
    mkdir: () => {},
    chdir: () => {},
    stop: () => true,
    start: () => true,
    cancel: () => {},
    setPaused: () => {},
    isPaused: () => false,
    runCommand: () => {},
    runFile: (path: string) => {
      runFilePaths.push(path);
      if (!options.manual) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => pendingRuns.push(resolve));
    },
  };

  return {
    lammps,
    runFilePaths,
    resolveRun: () => {
      const resolve = pendingRuns.shift();
      if (!resolve) {
        throw new Error("No pending runFile to resolve");
      }
      resolve();
    },
    setErrorMessage: (message: string) => {
      errorMessage = message;
    },
    readFile: (path: string) => {
      const data = files.get(path);
      if (data === undefined) {
        throw new Error(`No such fake file: ${path}`);
      }
      return typeof data === "string" ? data : new TextDecoder().decode(data);
    },
  };
}

export async function createTestStore(
  engine: FakeEngine,
  options: { libraryStorage?: ProjectStorage } = {},
): Promise<{
  store: Store<StoreModel>;
  libraryStorage: ProjectStorage;
  scratchStorage: ProjectStorage;
}> {
  const libraryStorage = options.libraryStorage ?? createMemoryProjectStorage();
  const scratchStorage = createMemoryProjectStorage();
  // The omovi/three post-timestep render pipeline is not under test here:
  // no modifiers keeps completed-run processing to plain engine getters and
  // the (empty) latest frame.
  const registry = new EngineRegistry([]);
  registry.setLammps(engine.lammps);
  const injections: StoreInjections = {
    libraryStorage,
    scratchStorage,
    engine: registry,
  };
  const store = createStore(storeModel, { injections });
  // The settings branch is persist()-wrapped; rehydration is async and
  // REPLACES store state when it lands. Await it so it cannot clobber the
  // setup dispatches below (it does, once earlier tests have populated
  // sessionStorage).
  await store.persist.resolveRehydration();
  return { store, libraryStorage, scratchStorage };
}

export function runRequest(
  overrides: Partial<Omit<RunRequest, "dirName" | "quick" | "sweepId">> = {},
): Omit<RunRequest, "dirName" | "quick" | "sweepId"> {
  return {
    inputScript: "in.lmp",
    vars: {},
    useKokkos: false,
    threads: 1,
    ...overrides,
  };
}

export function activeDirName(store: Store<StoreModel>): string {
  const active = store.getState().projects.active;
  if (!active) {
    throw new Error("Expected an active project");
  }
  return active.meta.dirName;
}

/** Read the persisted metadata independently of the store's active project. */
export async function persistedProject(
  storage: ProjectStorage,
  dirName: string,
): Promise<ProjectMeta> {
  const raw = await storage.read(dirName, PROJECT_META_PATH);
  return JSON.parse(
    typeof raw === "string" ? raw : new TextDecoder().decode(raw),
  ) as ProjectMeta;
}
