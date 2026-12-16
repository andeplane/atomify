import type { LammpsWeb } from "../types";
import { applyVariableOverrides } from "../utils/scriptVariables";
import {
  injectKokkosOptIn,
  prepareScriptForSerialStyles,
  scriptOptsIntoKokkos,
} from "../utils/kokkos";
import { prepareGroupInspection } from "../utils/lammpsGroups";

/** One input file of a run, as read from its snapshot. */
export interface RunInputFile {
  fileName: string;
  content: string | Uint8Array;
}

function isText(content: RunInputFile["content"]): content is string {
  return typeof content === "string";
}

/**
 * The files a fresh run writes into its engine workdir.
 *
 * KOKKOS is opt-in per simulation (a `suffix kk` line in the input script,
 * see utils/kokkos.ts). Scripts that don't opt in get every text input
 * preprocessed so their styles run serially under the always-on `-sf kk`
 * module, and every text input gets the group-inspection hooks. Binary inputs
 * (restart files, .npy…) are written byte-exact. Returns null when the input
 * script is not among the inputs (or is not text).
 */
export function prepareEngineInputs(
  inputs: RunInputFile[],
  inputScript: string,
  useKokkos: boolean,
  /**
   * False for the serial (non-KOKKOS) engine: it starts without `-sf kk`, so
   * scripts need no serial-style rewriting and no opt-in is injected.
   */
  kokkosEngine = true,
): {
  files: RunInputFile[];
  /** The input script as the user wrote it (plus an injected opt-in). */
  script: string;
  /** The input script as the engine runs it. */
  runScript: string;
} | null {
  const main = inputs.find((file) => file.fileName === inputScript);
  if (!main || !isText(main.content)) {
    return null;
  }
  const script =
    useKokkos && kokkosEngine ? injectKokkosOptIn(main.content) : main.content;
  const kokkos = scriptOptsIntoKokkos(script);
  const engineText = (content: string, options: { isMainScript: boolean }) =>
    prepareGroupInspection(
      kokkos || !kokkosEngine
        ? content
        : prepareScriptForSerialStyles(content, options),
    );
  const runScript = engineText(script, { isMainScript: true });
  const files = inputs.map((file): RunInputFile => {
    if (file === main) {
      return { fileName: file.fileName, content: runScript };
    }
    return isText(file.content)
      ? {
          fileName: file.fileName,
          content: engineText(file.content, { isMainScript: false }),
        }
      : file;
  });
  return { files, script, runScript };
}

/**
 * Applies a run's variable overrides by writing a copy of the input script
 * with the definition lines rewritten (applyVariableOverrides) into the
 * engine workdir, and returns the name of the script to execute (the input
 * script itself without vars). The project's script never changes.
 */
export function prepareVarsScript(
  run: {
    workdirId: string;
    inputScript: string;
    vars?: Record<string, number>;
  },
  inputScriptContent: string,
  engine: Pick<LammpsWeb, "writeFile">,
): string {
  if (!run.vars || Object.keys(run.vars).length === 0) {
    return run.inputScript;
  }

  const wrapperFileName = `_wrapper_${run.inputScript}`;
  engine.writeFile(
    `/${run.workdirId}/${wrapperFileName}`,
    applyVariableOverrides(inputScriptContent, run.vars),
  );

  return wrapperFileName;
}
