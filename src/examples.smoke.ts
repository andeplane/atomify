// @vitest-environment node
/**
 * Example-library smoke test: runs every simulation in
 * public/examples/examples.json against the real atomify wasm build
 * (lammps.js/wasm-atomify), the way the app does — same LammpsAdapter, same
 * startup args, same script preprocessing (KOKKOS serial-style wrapping +
 * group inspection), same #/bond directives, same per-step snapshot calls —
 * and fails on any LAMMPS error or snapshot exception.
 *
 * Slow (minutes) and needs the real ~50 MB module, so it is not part of
 * `npm test`. Run it with `npm run test:examples` (vitest.examples.config.mts),
 * e.g. after bumping lammps.js. Knobs (env vars):
 *   EXAMPLES_MAX_SECONDS  wall-clock budget per example before it is stopped
 *                         like the Stop button does (default 120); errors
 *                         after that point go unnoticed
 *   EXAMPLES_MAX_RUN      cap literal `run N` lengths so every command in long
 *                         scripts is reached within the budget (default 1000;
 *                         0 disables). Keep it generous: scripts that ramp a
 *                         parameter over a run (fix adapt + ramp()) blow up
 *                         when the run is cut too short (micelle at 200).
 *   EXAMPLES_FILTER       only run examples whose id contains this string
 *   EXAMPLES_DEBUG        echo LAMMPS output live and keep all of it in errors
 *   EXAMPLES_ENGINE       "serial" runs the atomify-serial build (no KOKKOS,
 *                         the engine Safari gets) the way the app does there:
 *                         plain startup args and no KOKKOS preprocessing
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import createThreadedModule from "lammps.js/wasm-atomify";
import createSerialModule from "lammps.js/wasm-atomify-serial";
import type { LAMMPSWeb, LammpsModule } from "lammps.js";

import { LammpsAdapter } from "./wasm/lammpsAdapter";
import {
  prepareScriptForSerialStyles,
  scriptOptsIntoKokkos,
} from "./utils/kokkos";
import {
  GROUP_INFO_FILE,
  GROUP_VARIABLE_FILE,
  parseLammpsGroups,
  prepareGroupInspection,
  splitGroupReady,
} from "./utils/lammpsGroups";
import { atomifyCommands, parseBond } from "./utils/parsers";

interface ExampleFile {
  fileName: string;
  url: string;
}
interface Example {
  id: string;
  title: string;
  inputScript: string;
  files: ExampleFile[];
}

const MS_PER_SECOND = 1000;
const STOP_GRACE_SECONDS = 90;
const MAX_STEP_ERRORS = 5;
const OUTPUT_TAIL_LINES = 8;
const LOAD_TIMEOUT_MS = 180_000;
const RELOAD_TIMEOUT_MS = 120_000;
const EXAMPLES_DIR = join(process.cwd(), "public", "examples");
const MAX_SECONDS = Number(process.env.EXAMPLES_MAX_SECONDS ?? 120);
const MAX_RUN = Number(process.env.EXAMPLES_MAX_RUN ?? 1000);
const FILTER = process.env.EXAMPLES_FILTER ?? "";
const SERIAL = process.env.EXAMPLES_ENGINE === "serial";
const createModule = SERIAL ? createSerialModule : createThreadedModule;
// Beyond the budget the Stop path needs a synced step to act on; a script
// stuck in one long command never reaches one, so give up on it eventually.
const HARD_TIMEOUT_MS = (MAX_SECONDS + STOP_GRACE_SECONDS) * MS_PER_SECOND;

const examples: Example[] = (
  JSON.parse(readFileSync(join(EXAMPLES_DIR, "examples.json"), "utf8")) as {
    examples: Example[];
  }
).examples.filter((example) => example.id.includes(FILTER));

function capRunLengths(content: string): string {
  if (!MAX_RUN) return content;
  return content.replace(
    /^([ \t]*run[ \t]+)(\d+)\b/gm,
    (line, prefix: string, steps: string) =>
      Number(steps) > MAX_RUN ? `${prefix}${MAX_RUN}` : line,
  );
}

/** Same transforms as the store's syncFilesWasm. */
function prepareFile(
  content: string,
  {
    isMainScript,
    kokkosOptIn,
  }: { isMainScript: boolean; kokkosOptIn: boolean },
): string {
  const styled =
    kokkosOptIn || SERIAL
      ? content
      : prepareScriptForSerialStyles(content, { isMainScript });
  return prepareGroupInspection(capRunLengths(styled));
}

interface Engine {
  module: LammpsModule;
  native: LAMMPSWeb;
  adapter: LammpsAdapter;
  output: string[];
  stepErrors: string[];
  hasRun: boolean;
}

function recordOutput(
  engine: Engine | undefined,
  output: string[],
  line: string,
) {
  let text = line;
  if (process.env.EXAMPLES_DEBUG) console.log("LMP>", text);
  const marker = splitGroupReady(text);
  if (marker.ready && engine) {
    const info = engine.module.FS.readFile(GROUP_INFO_FILE, {
      encoding: "utf8",
    });
    engine.module.FS.writeFile(
      GROUP_VARIABLE_FILE,
      engine.adapter.modifiers.prepareGroupVariables(
        parseLammpsGroups(String(info)),
      ),
    );
    if (!marker.before) return;
    text = marker.before;
  }
  engine?.adapter.modifiers.observeOutput(text);
  output.push(text);
}

function checkRunStats(native: LAMMPSWeb) {
  native.getCurrentStep();
  native.getRunMode();
  native.getRunStepsDone();
  native.getRunStepsTotal();
  native.getMemoryUsage();
  native.getThermo("spcpu");
  native.getThermo("cpuremain");
  native.getWalls();
}

// Mirror all native reads the worker performs per synced step.
function checkStep(engine: Engine) {
  const { native } = engine;
  try {
    const particles = native.syncParticlesWrapped();
    native.syncBondsWrapped();
    native.syncSimulationBox();
    engine.adapter.modifiers.snapshotModifiers(null, particles.count);
    checkRunStats(native);
  } catch (error) {
    if (engine.stepErrors.length < MAX_STEP_ERRORS) {
      engine.stepErrors.push(
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}

async function loadEngine(): Promise<Engine> {
  const output: string[] = [];
  const stepErrors: string[] = [];
  // Set once the module exists; the print callback reads it.
  const ref: { engine?: Engine } = {};
  const printLine = (...args: unknown[]) =>
    recordOutput(ref.engine, output, args.join(" "));
  const module = (await createModule({
    print: printLine,
    printErr: printLine,
  })) as unknown as LammpsModule;
  const native = new module.LAMMPSWeb();
  const adapter = new LammpsAdapter(module, native, {
    multithreaded: !SERIAL,
  });
  adapter.start();
  const engine: Engine = {
    module,
    native,
    adapter,
    output,
    stepErrors,
    hasRun: false,
  };
  ref.engine = engine;
  adapter.setStepListener(() => checkStep(engine));
  return engine;
}

function mkdirp(module: LammpsModule, path: string) {
  let current = "";
  for (const part of path.split("/").filter(Boolean)) {
    current += `/${part}`;
    if (!module.FS.analyzePath(current).exists) module.FS.mkdir(current);
  }
}

interface ExampleResult {
  error: string;
  stopped: boolean;
  steps: number;
  seconds: number;
}

function prepareExample(engine: Engine, example: Example) {
  const { module, native, adapter } = engine;
  const dir = `/examples/${example.id}`;
  mkdirp(module, dir);
  module.FS.chdir(dir);
  native.clearBondDistances();
  native.setBuildNeighborlist(false);

  const files = example.files.map((file) => ({
    fileName: file.fileName,
    content: readFileSync(join(EXAMPLES_DIR, file.url), "utf8"),
  }));
  const inputContent =
    files.find((file) => file.fileName === example.inputScript)?.content ?? "";
  const kokkosOptIn = scriptOptsIntoKokkos(inputContent);
  for (const file of files) {
    if (!file.content) continue;
    module.FS.writeFile(
      `${dir}/${file.fileName}`,
      prepareFile(file.content, {
        isMainScript: file.fileName === example.inputScript,
        kokkosOptIn,
      }),
    );
  }

  if (engine.hasRun) adapter.reset();
  engine.hasRun = true;
  for (const command of atomifyCommands(inputContent)) {
    const bond = parseBond(command);
    if (!bond) continue;
    native.setBondDistance(bond.atomType1, bond.atomType2, bond.distance);
    native.setBuildNeighborlist(true);
  }
  return `${dir}/${example.inputScript}`;
}

function snapshotError({ native, adapter }: Engine): string {
  try {
    const particles = native.syncParticlesWrapped();
    adapter.modifiers.snapshotModifiers(null, particles.count);
    return "";
  } catch (error) {
    return `final snapshot: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function exampleError(engine: Engine) {
  let error = engine.adapter.getErrorMessage();
  if (error.includes("Atomify::canceled")) error = "";
  if (!error) error = snapshotError(engine);
  if (!error && engine.stepErrors.length)
    error = `step snapshot: ${engine.stepErrors[0]}`;
  if (!error) error = engine.output.find((line) => /^ERROR/.test(line)) ?? "";
  if (error) {
    const tail = engine.output
      .slice(process.env.EXAMPLES_DEBUG ? 0 : -OUTPUT_TAIL_LINES)
      .join("\n");
    error = `${error}\n--- last output ---\n${tail}`;
  }
  return error;
}

async function runExample(
  engine: Engine,
  example: Example,
): Promise<ExampleResult> {
  const { native, adapter } = engine;
  const script = prepareExample(engine, example);
  engine.output.length = 0;
  engine.stepErrors.length = 0;
  const started = Date.now();
  let stopped = false;
  const budget = setTimeout(() => {
    stopped = true;
    adapter.cancel();
  }, MAX_SECONDS * MS_PER_SECOND);
  let hardTimer: ReturnType<typeof setTimeout> | undefined;
  const hardTimeout = new Promise<"hung">((resolve) => {
    hardTimer = setTimeout(() => resolve("hung"), HARD_TIMEOUT_MS);
  });
  const outcome = await Promise.race([
    adapter.runFile(script).then(() => "done" as const),
    hardTimeout,
  ]);
  clearTimeout(budget);
  clearTimeout(hardTimer);
  const seconds = (Date.now() - started) / MS_PER_SECOND;
  if (outcome === "hung") {
    return {
      error: `did not finish within ${HARD_TIMEOUT_MS / MS_PER_SECOND}s (no synced step to stop on)`,
      stopped,
      steps: 0,
      seconds,
    };
  }

  if (stopped) {
    // A stopped run resolves runFile after a grace period while the wasm may
    // still be unwinding (calls would return asyncify promises), so don't
    // touch this engine again: report it and let the caller load a fresh one.
    return { error: "", stopped, steps: -1, seconds };
  }
  return {
    error: exampleError(engine),
    stopped,
    steps: native.getCurrentStep(),
    seconds,
  };
}

async function tryExample(
  engine: Engine,
  example: Example,
): Promise<ExampleResult> {
  try {
    return await runExample(engine, example);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      stopped: false,
      steps: 0,
      seconds: 0,
    };
  }
}

describe("example library", () => {
  let engine: Engine;
  const failures: string[] = [];

  beforeAll(async () => {
    engine = await loadEngine();
  }, LOAD_TIMEOUT_MS);

  afterAll(() => {
    if (failures.length) {
      console.log(`\nFailing examples:\n${failures.join("\n")}`);
    }
  });

  it.each(examples.map((example) => [example.id, example] as const))(
    "%s",
    async (_id, example) => {
      const result = await tryExample(engine, example);
      console.log(
        `${example.id}: ${result.error ? "FAILED" : "ok"} ` +
          `(${result.seconds.toFixed(1)}s, step ${result.steps}` +
          `${result.stopped ? ", stopped at budget" : ""})`,
      );
      if (result.error) failures.push(example.id);
      if (result.error || result.stopped) {
        // A crashed, hung or stopped module poisons later runs; start fresh.
        engine = await loadEngine();
      }
      expect(result.error).toBe("");
    },
    HARD_TIMEOUT_MS + RELOAD_TIMEOUT_MS,
  );
});
