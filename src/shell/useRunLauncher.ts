import { useCallback, useState } from "react";
import { useStore, useStoreActions } from "../hooks";
import { useExamples, type Example } from "../hooks/useExamples";
import { isScriptFile, type ActiveProject } from "../store/projects";
import { scriptOptsIntoKokkos } from "../utils/kokkos";
import { track } from "../utils/metrics";
import { defaultThreadCount } from "./runPlan";
import type { ShellUI } from "./ShellContext";
import { exampleProjectFiles } from "./modals/NewProjectModal";

/** Prefer a valid designation, otherwise choose only an unambiguous input. */
function inputForRun(current: ActiveProject) {
  const designated = current.meta.inputScript;
  const scripts = current.files.filter(
    (file) => file.type !== "directory" && isScriptFile(file.path, designated),
  );
  if (designated && scripts.some((file) => file.path === designated))
    return designated;
  return scripts.length === 1 ? scripts[0].path : undefined;
}

export function useRunLauncher(notify: ShellUI["notify"]) {
  const store = useStore();
  const examples = useExamples();
  const flushPendingSaves = useStoreActions(
    (actions) => actions.projects.flushPendingSaves,
  );
  const createProject = useStoreActions(
    (actions) => actions.projects.createProject,
  );
  const setInputScript = useStoreActions(
    (actions) => actions.projects.setInputScript,
  );
  const startRuns = useStoreActions((actions) => actions.projects.startRuns);
  const readFile = useStoreActions((actions) => actions.projects.readFile);
  const [runModal, setRunModal] = useState<{ choosingInput: boolean } | null>(
    null,
  );
  // --- Run launcher ----------------------------------------------------------------
  const launch = useCallback(
    async (
      inputScript: string,
      vars: Record<string, number>,
      origin: "button" | "file" = "button",
    ) => {
      let useKokkos = false;
      try {
        useKokkos = scriptOptsIntoKokkos(await readFile(inputScript));
      } catch {
        // unreadable script: let the engine report the real error
      }
      await startRuns([
        { inputScript, vars, useKokkos, threads: defaultThreadCount(), origin },
      ]);
    },
    [readFile, startRuns],
  );

  const runProject = useCallback(
    async function saveAndRunProject() {
      // "Save & run": persist editor changes before the run snapshots the tree.
      await flushPendingSaves();
      const current = store.getState().projects.active;
      if (!current) return;

      const input = inputForRun(current);
      if (!input) {
        // 0 or >1 candidates: the modal explains / lets the user choose.
        return setRunModal({ choosingInput: true });
      }
      if (input !== current.meta.inputScript) await setInputScript(input);
      await launch(input, {});
    },
    [store, setInputScript, launch, flushPendingSaves],
  );

  const quickRunExample = useCallback(
    (example: Example) => {
      track("QuickRun.Start", { exampleId: example.id });
      void createProject({
        displayName: `Quick run — ${example.title}`,
        quick: true,
        autoStart: true,
        files: exampleProjectFiles(example),
        inputScript: example.inputScript,
        source: { type: "example", exampleId: example.id },
      }).catch((error: unknown) => {
        notify.error({
          message: "Could not start the quick run",
          description: error instanceof Error ? error.message : String(error),
        });
      });
    },
    [createProject, notify],
  );

  return {
    examples,
    launch,
    runProject,
    quickRunExample,
    runModal,
    setRunModal,
  };
}
