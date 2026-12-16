import { useMemo, useState } from "react";
import {
  useEngineState,
  useStore,
  useStoreActions,
  useStoreState,
} from "../hooks";
import { track } from "../utils/metrics";
import type { SettingsTab, ShellUI } from "./ShellContext";
import { useRunLauncher } from "./useRunLauncher";

import NewRunModal from "./modals/NewRunModal";
import NewProjectModal from "./modals/NewProjectModal";
import SettingsModal from "./modals/SettingsModal";
import RenameModal from "./modals/RenameModal";
import DeleteProjectModal from "./modals/DeleteProjectModal";

export function useShellServices({
  notify,
  startTour,
}: {
  notify: ShellUI["notify"];
  startTour: () => void;
}) {
  const store = useStore();
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const lammps = useEngineState((objects) => objects.lammps);
  // Set when the engine failed to load or its worker crashed mid-session.
  const engineError = useStoreState((state) => state.app.engineError);

  // --- Modal state -----------------------------------------------------------
  const [newProject, setNewProject] = useState<{
    open: boolean;
    exampleId?: string;
  }>({ open: false });
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const {
    examples,
    launch,
    runProject,
    quickRunExample,
    runModal,
    setRunModal,
  } = useRunLauncher(notify);

  const ui = useMemo<ShellUI>(
    () => ({
      notify,
      openNewProject: (exampleId) => setNewProject({ open: true, exampleId }),
      openSettings: (tab) => setSettingsTab(tab ?? "general"),
      openDeleteProject: (dirName) => setDeleteTarget(dirName),
      openRename: () => setRenameOpen(true),
      openNewRun: (options) =>
        setRunModal({ choosingInput: options?.choosingInput ?? false }),
      quickRunExample,
      useExampleAsProject: (example) => {
        track("Example.UseAsProject", { exampleId: example.id });
        setNewProject({ open: true, exampleId: example.id });
      },
      runProject,
      runFile: (path) => launch(path, {}, "file"),
      runAgain: (inputScript, vars) => launch(inputScript, vars),
      // The engine proxy owns run control; cancel also releases a paused run.
      stopRun: () => lammps?.cancel(),
      engineReady: lammps !== undefined && !engineError,
      examples,
      startTour,
    }),
    [
      startTour,
      setRunModal,
      notify,
      quickRunExample,
      runProject,
      launch,
      lammps,
      engineError,
      examples,
    ],
  );

  const dialogs = (
    <>
      <NewRunModal
        open={runModal !== null}
        choosingInput={runModal?.choosingInput ?? false}
        onClose={() => setRunModal(null)}
        onGoToFiles={() => {
          setRunModal(null);
          const current = store.getState().projects.screen;
          if (current.name === "project") {
            setScreen({
              name: "project",
              dirName: current.dirName,
              tab: "files",
            });
          }
        }}
      />
      <NewProjectModal
        open={newProject.open}
        initialExampleId={newProject.exampleId}
        onClose={() => setNewProject({ open: false })}
      />
      <SettingsModal
        open={settingsTab !== null}
        tab={settingsTab ?? "general"}
        onTabChange={setSettingsTab}
        onClose={() => setSettingsTab(null)}
      />
      {renameOpen && (
        <RenameModal open={renameOpen} onClose={() => setRenameOpen(false)} />
      )}
      {deleteTarget && (
        <DeleteProjectModal
          dirName={deleteTarget}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
  return { ui, dialogs };
}
