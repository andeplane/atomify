import type { ProjectStorage, RunMeta } from "../../storage";
import {
  allocateRunDir,
  readRunMeta,
  RUNS_DIR,
  snapshotWorkingTree,
  writeRunMeta,
} from "../../storage";
import type { LammpsWeb } from "../../types";
import {
  continuationScript,
  validContinuationSteps,
} from "../../utils/continuation";
import type { Actions } from "easy-peasy";
import type { ProjectsModel, ResidentRun, RunRequest } from "./types";

interface RunContext {
  request: RunRequest;
  storage: ProjectStorage;
  lammps: LammpsWeb;
  resident?: ResidentRun;
  loadedWorkdir?: string;
}

interface Parent {
  id: string;
  meta: RunMeta;
  inputFiles: string[];
  continuation?: { workdirId: string; steps: number };
}

function canContinue(context: RunContext, steps: number): boolean {
  const { resident, request, lammps, loadedWorkdir } = context;
  return (
    validContinuationSteps(steps) &&
    !!resident &&
    resident.dirName === request.dirName &&
    resident.quick === request.quick &&
    resident.runId === request.continueFrom?.runId &&
    loadedWorkdir === resident.workdirId &&
    !lammps.getIsRunning() &&
    lammps.getNumAtoms() !== 0
  );
}

export function completedSimulation(
  meta: RunMeta | null,
): meta is RunMeta & { status: "completed" } {
  return meta?.status === "completed" && !meta.viewOnly;
}

/** Replays can use any saved snapshot, continuations need a matching live engine. */
async function resolveParent(
  context: RunContext,
  id: string,
): Promise<Parent | { notice: string }> {
  const { storage, request, resident } = context;
  const continuation = request.continueFrom;
  if (continuation && !canContinue(context, continuation.steps))
    return {
      notice:
        "This run is no longer loaded in the engine. Run it again before continuing.",
    };

  const meta = await readRunMeta(storage, request.dirName, id);
  const unavailable = {
    notice: "Only a completed simulation can be continued.",
  };
  if (!completedSimulation(meta) || (request.replayOf && !meta.inputFiles))
    return unavailable;
  if (continuation && resident) {
    return {
      id,
      meta,
      inputFiles: resident.inputFiles,
      continuation: {
        workdirId: resident.workdirId,
        steps: continuation.steps,
      },
    };
  }
  if (!meta.inputFiles) return unavailable;
  return { id, meta, inputFiles: meta.inputFiles };
}

interface Destination {
  storage: ProjectStorage;
  dirName: string;
  runId: string;
}

async function copyParentInputs(
  { storage, dirName, runId }: Destination,
  parent: Parent,
) {
  // Copy the original inputs, never today's working tree or the parent outputs.
  const copied = [...parent.inputFiles];
  const source = `${RUNS_DIR}/${parent.id}`;
  const destination = `${RUNS_DIR}/${runId}`;
  for (const path of copied) {
    const content = await storage.read(dirName, `${source}/${path}`);
    await storage.write(dirName, `${destination}/${path}`, content);
  }

  let inputScript = parent.meta.inputScript;
  if (parent.continuation) {
    const parentInput = await storage.read(dirName, `${source}/${inputScript}`);
    if (typeof parentInput !== "string")
      throw new Error("The parent input script is not text.");
    inputScript = `in.continue-${runId}`;
    while (copied.includes(inputScript)) inputScript = `_${inputScript}`;
    await storage.write(
      dirName,
      `${destination}/${inputScript}`,
      `${parentInput}\n# Additional steps after ${parent.id}\n${continuationScript(parent.continuation.steps)}`,
    );
    copied.push(inputScript);
  }
  return {
    copied,
    inputScript,
    vars: parent.meta.vars ?? {},
    gaps: parent.meta.snapshotGaps,
  };
}

/** Own the real run id before the first file copy. Focus reconciliation treats
 * an unowned run directory as interrupted, even during a long snapshot. */
export async function prepareRun(
  actions: Actions<ProjectsModel>,
  context: RunContext,
) {
  const { storage, request, lammps } = context;
  const { dirName, quick, continueFrom, replayOf, sweepId } = request;
  const sourceId = continueFrom?.runId ?? replayOf;
  const parent = sourceId ? await resolveParent(context, sourceId) : undefined;
  if (parent && "notice" in parent) {
    actions.setNotice(parent.notice);
    actions.setActiveRun(undefined);
    actions.setRunQueue([]);
    return;
  }

  const startTimestep = continueFrom ? lammps.getTimesteps() : undefined;
  actions.setResidentRun(undefined);
  await actions.flushPendingSaves();
  const runId = await allocateRunDir(storage, dirName);
  actions.setActiveRun({ dirName, runId, quick });
  const { inputScript, vars, copied, gaps } = parent
    ? await copyParentInputs({ storage, dirName, runId }, parent)
    : {
        inputScript: request.inputScript,
        vars: request.vars,
        ...(await snapshotWorkingTree(storage, dirName, runId)),
      };
  const meta: RunMeta = {
    ...(request.viewOnly ? { viewOnly: true } : {}),
    schemaVersion: 1,
    id: runId,
    inputScript,
    vars: Object.keys(vars).length ? vars : undefined,
    continuationOf: continueFrom?.runId,
    replayOf,
    inputFiles: copied,
    continuedFromTimestep: startTimestep,
    sweepId,
    status: "running",
    startedAt: new Date().toISOString(),
    snapshotGaps: gaps?.length ? gaps : undefined,
    origin: sweepId ? "sweep" : "app",
  };
  await writeRunMeta(storage, dirName, meta);
  return { meta, copied, continuation: parent?.continuation };
}
