import { useCallback, useEffect, useRef } from "react";
import { Button } from "antd";
import { useStore, useStoreActions, useStoreState } from "../hooks";
import type { ActiveProject, Screen, ProjectsModel } from "../store/projects";
import type { ShellUI } from "./ShellContext";
import { runNumber } from "./format";

/** Model notices that the rich run-finished toast already covers. */
const RUN_NOTICE = /^Run #\S+ (completed|failed|canceled|interrupted)\.$/;

const BUTTON_GAP = 8;

type FinishedRun = NonNullable<ProjectsModel["activeRun"]>;

function completionStatus(
  currentActive: ActiveProject | undefined,
  { dirName, runId }: FinishedRun,
) {
  const finished =
    currentActive?.meta.dirName === dirName
      ? currentActive.runs.find((run) => run.runId === runId)
      : undefined;
  // The runs list refresh may not have landed yet when activeRun clears;
  // a still-"running" status here is just stale.
  const rawStatus = finished?.meta?.status;
  return !rawStatus || rawStatus === "running" ? "finished" : rawStatus;
}

function isCurrentRun(current: Screen, { dirName, runId }: FinishedRun) {
  return (
    current.name === "project" &&
    current.dirName === dirName &&
    current.runId === runId
  );
}

export function useRunNotices(notify: ShellUI["notify"]) {
  const store = useStore();
  const activeRun = useStoreState((state) => state.projects.activeRun);
  const notice = useStoreState((state) => state.projects.notice);
  const openProject = useStoreActions(
    (actions) => actions.projects.openProject,
  );
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const setNotice = useStoreActions((actions) => actions.projects.setNotice);
  // --- Notices as toasts --------------------------------------------------------
  useEffect(() => {
    if (!notice) {
      return;
    }
    if (!RUN_NOTICE.test(notice)) {
      notify.info({ message: notice });
    }
    setNotice(undefined);
  }, [notice, setNotice, notify]);

  // --- Rich run-finished toast (ADR-003 §4.3) ------------------------------------
  const showCompletion = useCallback(
    (previous: FinishedRun) => {
      const { dirName, runId, quick } = previous;
      const projects = store.getState().projects;
      if (isCurrentRun(projects.screen, previous)) return;
      const status = completionStatus(projects.active, previous);
      const key = `run-finished-${runId}`;
      const goTo = (tab: "runs" | "notebook") => {
        notify.destroy(key);
        void openProject({ dirName, quick, tab }).then(() => {
          if (tab === "runs") {
            setScreen({ name: "project", dirName, tab: "runs", runId });
          }
        });
      };
      notify.info({
        key,
        message: `Run #${runNumber(runId)} ${status}`,
        btn: (
          <span style={{ display: "inline-flex", gap: BUTTON_GAP }}>
            <Button size="small" onClick={() => goTo("runs")}>
              View
            </Button>
            {!quick && (
              <Button size="small" onClick={() => goTo("notebook")}>
                Analyze in notebook
              </Button>
            )}
          </span>
        ),
      });
    },
    [openProject, setScreen, store, notify],
  );
  const previousRunRef = useRef(activeRun);
  useEffect(
    function onRunFinished() {
      const previous = previousRunRef.current;
      previousRunRef.current = activeRun;
      if (!previous || activeRun) {
        return;
      }
      showCompletion(previous);
    },
    [activeRun, showCompletion],
  );
}
