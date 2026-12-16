/// <reference lib="webworker" />
import {
  GROUP_INFO_FILE,
  GROUP_VARIABLE_FILE,
  parseLammpsGroups,
  splitGroupReady,
} from "../utils/lammpsGroups";
/**
 * LAMMPS Web Worker entry.
 *
 * The threaded atomify wasm build is a multithreaded KOKKOS/pthreads + ASYNCIFY
 * module (the serial build, for contexts without SharedArrayBuffer, runs here
 * too so both share one code path). A pthreads module cannot initialize on the browser main thread (its
 * thread-pool handshake blocks on Atomics.wait, forbidden off a Worker), so the
 * module is created and driven entirely here, inside a Worker, where pthreads
 * and SharedArrayBuffer work. This worker owns the wasm module and the
 * LammpsAdapter; it streams each synced step as an EngineFrame (typed arrays
 * copied out of the heap inside the asyncify-safe step callback) to the main
 * thread, which renders it with omovi.
 */
import { LammpsAdapter } from "./lammpsAdapter";
import { frameTransferables, type EngineFrame } from "./engineFrame";
import { heapView, XYZ_COMPONENTS, BOX_MATRIX_ELEMENTS } from "./heap";
import { snapshotWorkdir } from "./workdir";
import { FrameGate } from "./frameGate";
import {
  LAMMPS_JS_VERSION,
  WORKER_PROTOCOL_VERSION,
  type WorkerCommand,
  type WorkerEvent,
} from "./workerMessages";
import type { EngineVariant } from "./engineVariant";
import type {
  LAMMPSWeb as NativeLammps,
  LammpsModule,
  ParticleSnapshot,
  BondSnapshot,
  BoxSnapshot,
  ModifierCategory,
} from "lammps.js";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

let module: LammpsModule | undefined;
let native: NativeLammps | undefined;
let adapter: LammpsAdapter | undefined;
// True once a run has been started in this worker. Kokkos is initialized once
// at load; every subsequent run must `clear` LAMMPS to a fresh state first.
let hasStartedARun = false;
// Which per-atom compute (if any) the main thread is coloring by. Its per-atom
// values are streamed each step; null streams none.
let perAtomTarget: { category: ModifierCategory; name: string } | null = null;

function post(event: WorkerEvent, transfer?: Transferable[]) {
  ctx.postMessage(event, transfer ?? []);
}

function postReady() {
  post({
    type: "ready",
    protocolVersion: WORKER_PROTOCOL_VERSION,
    engineVersion: LAMMPS_JS_VERSION,
  });
}

// At most one streamed frame is unacknowledged by the main thread; frames
// synced meanwhile are skipped (only the latest is kept, see frameGate.ts).
const frames = new FrameGate((frame) =>
  post({ type: "step", frame }, frameTransferables(frame)),
);

// Commands that call into compiled wasm must NOT run while a run is active:
// between step callbacks the module is asyncify-suspended (emscripten_sleep),
// and re-entering a suspended module corrupts the asyncify state — the run's
// final rewind is then lost, runFile never settles, and the app wedges after
// the run completes (reproduced deterministically with setAsyncStepFrequency
// landing between steps). Defer such commands to the next safe step window
// (streamStep runs inside the step callback) or to run end.
let runActive = false;
const deferredNativeCalls: Array<() => void> = [];
function callNativeSafely(fn: () => void) {
  if (runActive) {
    deferredNativeCalls.push(fn);
  } else {
    fn();
  }
}
function flushDeferredNativeCalls() {
  while (deferredNativeCalls.length) {
    try {
      deferredNativeCalls.shift()!();
    } catch (error) {
      post({
        type: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

// Stopping a run via native.stop() ends the run cleanly (LAMMPS prints its
// summary and the adapter resolves runFile), but this build's ASYNCIFY unwind
// then rejects an internal promise with "function signature mismatch". That
// rejection is benign — swallow it so it doesn't surface as an uncaught error.
ctx.addEventListener("unhandledrejection", (e: PromiseRejectionEvent) => {
  const reason = e.reason;
  const message =
    reason instanceof Error ? reason.message : String(reason ?? "");
  if (message.includes("function signature mismatch")) {
    e.preventDefault();
  }
});

/** mkdir -p: create every missing parent, ignoring "already exists". */
function mkdirp(path: string) {
  if (!module) return;
  const parts = path.split("/").filter(Boolean);
  let current = "";
  for (const part of parts) {
    current += "/" + part;
    if (!module.FS.analyzePath(current).exists) {
      try {
        module.FS.mkdir(current);
      } catch {
        // Racing/duplicate mkdir — the path exists, which is all we need.
      }
    }
  }
}

/**
 * Read the current step out of the wasm heap and stream it to the main thread
 * as an EngineFrame. Runs synchronously inside the adapter's step listener,
 * the only window where touching the (otherwise asyncify-suspended) module is
 * safe. Every array is copied once into a fresh buffer, and every buffer is
 * transferred, so the main thread reads them in place.
 *
 * The frame is built even when the gate will skip it: the heap can only be
 * read here, and the parked frame is what reaches the screen if the run then
 * pauses or stops before another sync. `force` posts it regardless of an
 * unacked frame (the final frame at run end).
 */
function streamStep(force = false) {
  if (!module || !native) return;
  // Safe window: the wasm is not suspended here. Apply any commands that
  // arrived (deferred) while it was.
  flushDeferredNativeCalls();
  const particles: ParticleSnapshot = native.syncParticlesWrapped();
  const count = particles.count;

  const positions = heapView(
    module.HEAPF32,
    particles.positions,
    XYZ_COMPONENTS * count,
  ).slice();
  const types = heapView(module.HEAP32, particles.types, count).slice();
  const ids = heapView(module.HEAP32, particles.ids, count).slice();

  // Bonds: topology + neighborlist-distance derived. Built per synced step by
  // fix js/async (needs setBuildNeighborlist / setBondDistance), so this must
  // run here in the safe step window. count is 0 for non-molecular sims.
  const bonds: BondSnapshot = native.syncBondsWrapped();
  const bondCount = bonds.count;
  const endpointSize = XYZ_COMPONENTS * bondCount;
  const bondFirst = heapView(module.HEAPF32, bonds.first, endpointSize).slice();
  const bondSecond = heapView(
    module.HEAPF32,
    bonds.second,
    endpointSize,
  ).slice();

  const box: BoxSnapshot = native.syncSimulationBox();
  const boxMatrix = heapView(
    module.HEAPF32,
    box.matrix,
    BOX_MATRIX_ELEMENTS,
  ).slice();
  const origin = heapView(module.HEAPF32, box.origin, XYZ_COMPONENTS).slice();

  // Computes / fixes / variables (+ per-atom coloring data). Also runs inside
  // this safe step window, since it invokes computes and reads the heap.
  const { modifiers, perAtom, radii, groups } = adapter
    ? adapter.modifiers.snapshotModifiers(perAtomTarget, count)
    : {
        modifiers: [],
        perAtom: null,
        radii: null,
        groups: { names: [], masks: new Uint32Array(0) },
      };

  const frame: EngineFrame = {
    step: native.getCurrentStep(),
    count,
    positions,
    types,
    ids,
    radii,
    bondCount,
    bondFirst,
    bondSecond,
    boxMatrix,
    origin,
    dimension: box.dimension,
    unitStyle: adapter?.modifiers.getUnitStyle(),
    runMode: native.getRunMode(),
    runStepsDone: native.getRunStepsDone(),
    runStepsTotal: native.getRunStepsTotal(),
    modifiers,
    groups,
    perAtom,
    memoryUsage: native.getMemoryUsage(),
    timestepsPerSecond: native.getThermo("spcpu"),
    cpuRemain: native.getThermo("cpuremain"),
    walls: native.getWalls(),
  };
  frames.offer(frame, force);
}

/**
 * Fetch a variant's emscripten glue (embedded wasm) once and import
 * createModule from a blob URL of it. The `?url` imports are spelled out per
 * variant so Vite can resolve each as a static asset; `@vite-ignore` keeps it
 * from bundling/splitting the giant module itself.
 */
async function fetchModule({ multithreaded }: { multithreaded: boolean }) {
  const moduleUrl: string = (
    multithreaded
      ? ((await import("lammps.js/wasm-atomify?url")) as { default: string })
      : ((await import("lammps.js/wasm-atomify-serial?url")) as {
          default: string;
        })
  ).default;
  const blob = await (await fetch(moduleUrl)).blob();
  const blobUrl = URL.createObjectURL(blob);
  const createModule = (
    (await import(/* @vite-ignore */ blobUrl)) as {
      default: typeof import("lammps.js/wasm-atomify").default;
    }
  ).default;
  return { blob, createModule };
}

async function load(variant: EngineVariant) {
  if (module) {
    postReady();
    return;
  }
  const printLine = (...args: unknown[]) => {
    let text = args.join(" ");
    const marker = splitGroupReady(text);
    if (marker.ready && module && adapter) {
      // Pure JS/MEMFS work inside the print callback; no nested native calls.
      // LAMMPS executes this generated include after print returns, before run.
      const info = module.FS.readFile(GROUP_INFO_FILE, { encoding: "utf8" });
      module.FS.writeFile(
        GROUP_VARIABLE_FILE,
        adapter.modifiers.prepareGroupVariables(
          parseLammpsGroups(String(info)),
        ),
      );
      if (!marker.before) return;
      text = marker.before;
    }
    adapter?.modifiers.observeOutput(text);
    post({ type: "printed", text });
  };

  // Fetch the emscripten glue (embedded wasm, ~50 MB) once and keep it as a
  // Blob (see fetchModule). Passing the Blob as `mainScriptUrlOrBlob` is
  // essential for the threaded KOKKOS/pthreads build: without
  // it, emscripten spawns each of the 8 pthread workers via
  // `new Worker(new URL("lammps-atomify.js", import.meta.url))`, and 8
  // concurrent 50 MB fetches overflow Chromium's disk cache
  // (net::ERR_CACHE_WRITE_FAILURE), aborting the module. With the Blob, every
  // pthread instantiates from the in-memory blob URL — no per-worker fetch.
  // The serial build spawns no pthreads and ignores it.
  const options = { multithreaded: variant === "threaded" };
  const { blob, createModule } = await fetchModule(options);

  module = (await createModule({
    print: printLine,
    printErr: printLine,
    mainScriptUrlOrBlob: blob,
  })) as LammpsModule;
  native = new module.LAMMPSWeb();
  adapter = new LammpsAdapter(module, native, options);
  // Start the Kokkos runtime (threaded build) once, here in the worker where
  // the pthread handshake can block. Startup args are constant for the module's life;
  // per-simulation acceleration is decided by the script (see utils/kokkos.ts).
  adapter.start();
  adapter.setStepListener(streamStep);
  postReady();
}

function startRun() {
  // Kokkos is running. Reset the box and atoms only on subsequent runs.
  if (hasStartedARun) adapter?.reset();
  hasStartedARun = true;
  adapter?.setStepListener(streamStep);
}

type Command<K extends WorkerCommand["type"]> = Extract<
  WorkerCommand,
  { type: K }
>;

async function runFile({ path, requestId }: Command<"runFile">) {
  runActive = true;
  let runError = "";
  try {
    if (!adapter) return;
    await adapter.runFile(path);
    // run 0 does not invoke the per-step callback. Capture the initialized
    // structure after WASM unwinds. The proxy needs it before runFinished.
    if (!adapter.getErrorMessage()) streamStep(true);
  } catch (error) {
    runError = error instanceof Error ? error.message : String(error);
    post({ type: "error", message: runError });
  } finally {
    runActive = false;
    // Always settle the proxy, including missing-engine and exception paths.
    // Apply late native commands and send any parked frame before the reply.
    flushDeferredNativeCalls();
    frames.flush();
    post({
      type: "runFinished",
      requestId,
      error:
        runError ||
        (adapter ? adapter.getErrorMessage() : "LAMMPS module not loaded"),
    });
  }
}

function replyWithSnapshot({
  dir,
  maxBytes,
  requestId,
}: Command<"snapshotWorkdir">) {
  try {
    const { files, skipped } = snapshotWorkdir(module?.FS, dir, maxBytes);
    post(
      { type: "workdirSnapshot", requestId, files, skipped },
      files.map((file) => file.bytes),
    );
  } catch (error) {
    // Even an allocation failure must release the proxy's pending promise.
    post({ type: "workdirSnapshot", requestId, files: [], skipped: [] });
    const message = error instanceof Error ? error.message : String(error);
    post({ type: "error", message: `snapshotWorkdir failed: ${message}` });
  }
}

function writeFile({ path, content }: Command<"writeFile">) {
  if (!module) return;
  const slash = path.lastIndexOf("/");
  if (slash > 0) mkdirp(path.slice(0, slash));
  module.FS.writeFile(path, content);
}

/** The remaining commands call compiled code and must use a safe window. */
function applyNativeCommand(
  cmd: Command<
    | "setSyncFrequency"
    | "setBuildNeighborlist"
    | "setBondDistance"
    | "clearBondDistances"
    | "runCommand"
  >,
) {
  switch (cmd.type) {
    case "setSyncFrequency":
      return adapter?.setSyncFrequency(cmd.every);
    case "setBuildNeighborlist":
      return native?.setBuildNeighborlist(cmd.build);
    case "setBondDistance":
      return native?.setBondDistance(cmd.type1, cmd.type2, cmd.distance);
    case "clearBondDistances":
      return native?.clearBondDistances();
    case "runCommand":
      return native?.runCommand(cmd.command);
  }
}

async function receiveCommand({ data: cmd }: MessageEvent<WorkerCommand>) {
  try {
    switch (cmd.type) {
      case "load":
        return await load(cmd.variant);
      case "writeFile":
        return writeFile(cmd);
      case "mkdir":
        return mkdirp(cmd.path);
      case "chdir":
        mkdirp(cmd.path);
        return module?.FS.chdir(cmd.path);
      case "start":
        return startRun();
      case "runFile":
        return await runFile(cmd);
      case "cancel":
        return adapter?.cancel();
      case "pause":
        // Plain JS state. The wait loop must see this even while suspended.
        return adapter?.setPaused(cmd.paused);
      case "frameAck":
        return frames.ack();
      case "setPerAtomModifier":
        perAtomTarget = cmd.name
          ? { category: cmd.category, name: cmd.name }
          : null;
        return;
      case "snapshotWorkdir":
        return replyWithSnapshot(cmd);
      default:
        callNativeSafely(() => applyNativeCommand(cmd));
    }
  } catch (error) {
    post({
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

ctx.onmessage = receiveCommand;
