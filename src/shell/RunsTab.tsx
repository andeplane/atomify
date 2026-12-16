/**
 * Runs tab (ADR-003 §4): newest-first run rows with status icon, #NNN,
 * script, summary, vars, and a live progress bar; queued sweep entries from
 * the in-memory queue; sweep group headers with "Cancel remaining".
 */

import { Fragment, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useStoreActions, useStoreState } from "../hooks";
import type { RunRequest } from "../store/projects";
import { runNumber } from "./format";
import { ConfirmModal, MONO } from "./ui";
import {
  type RunItem,
  itemSweepId,
  sweepHeaderAt,
  sweepRangeLabel,
  projectRuns,
} from "./runList";
import { QueuedRun, HistoryRun } from "./RunRows";

function SweepHeader({
  items,
  sweepId,
  runQueue,
  onCancel,
}: {
  items: RunItem[];
  sweepId: string;
  runQueue: RunRequest[];
  onCancel: () => void;
}) {
  const group = items.filter((i) => itemSweepId(i) === sweepId);
  const groupSize = group.length;
  const range = sweepRangeLabel(group);
  const remaining = runQueue.filter(
    (request) => request.sweepId === sweepId,
  ).length;
  return (
    <div
      data-testid={`sweep-header-${sweepId}`}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "8px 20px 0",
        marginTop: 4,
      }}
    >
      <span
        style={{
          fontSize: 11.5,
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: "var(--text-3)",
          flexShrink: 0,
        }}
      >
        Sweep{range ? ` · ${range}` : ""} · {groupSize} runs
      </span>
      <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
      {remaining > 0 && (
        <button
          onClick={onCancel}
          data-testid="cancel-remaining"
          className="shell-outline-danger-hover"
          style={{
            padding: "4px 10px",
            borderRadius: 7,
            border: "1px solid var(--border-strong)",
            background: "transparent",
            color: "var(--text-2)",
            fontWeight: 600,
            fontSize: 11.5,
            cursor: "pointer",
            fontFamily: "inherit",
            flexShrink: 0,
          }}
        >
          Cancel remaining ({remaining})
        </button>
      )}
    </div>
  );
}

function RunsTab() {
  const active = useStoreState((state) => state.projects.active);
  const activeRun = useStoreState((state) => state.projects.activeRun);
  const runQueue = useStoreState((state) => state.projects.runQueue);
  const runTimesteps = useStoreState(
    (state) => state.simulationStatus.runTimesteps,
  );
  const runTotalTimesteps = useStoreState(
    (state) => state.simulationStatus.runTotalTimesteps,
  );
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const cancelQueuedRuns = useStoreActions(
    (actions) => actions.projects.cancelQueuedRuns,
  );
  const deleteRun = useStoreActions((actions) => actions.projects.deleteRun);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const dirName = active?.meta.dirName;
  const items = useMemo(
    () => projectRuns(runQueue, active?.runs, dirName),
    [runQueue, active?.runs, dirName],
  );

  if (!active || !dirName) {
    return null;
  }

  const percent =
    runTotalTimesteps > 0
      ? Math.min(100, Math.round((100 * runTimesteps) / runTotalTimesteps))
      : 0;

  const rows: ReactNode[] = [];
  items.forEach((item, index) => {
    const sweepId = sweepHeaderAt(items, index);
    if (sweepId) {
      rows.push(
        <SweepHeader
          key={`header-${sweepId}-${index}`}
          items={items}
          sweepId={sweepId}
          runQueue={runQueue}
          onCancel={() => cancelQueuedRuns()}
        />,
      );
    }

    if (item.kind === "queued") {
      rows.push(<QueuedRun key={`queued-${item.queueIndex}`} item={item} />);
      return;
    }

    const entry = item.entry;
    const live =
      activeRun?.runId === entry.runId && activeRun.dirName === dirName;
    rows.push(
      <HistoryRun
        key={entry.runId}
        entry={entry}
        progress={live ? { runTimesteps, percent } : undefined}
        onOpen={() =>
          setScreen({
            name: "project",
            dirName,
            tab: "runs",
            runId: entry.runId,
          })
        }
        onDelete={() => setDeleteTarget(entry.runId)}
      />,
    );
  });

  function confirmDelete() {
    const runId = deleteTarget;
    setDeleteTarget(null);
    if (runId) void deleteRun(runId);
  }

  return (
    <div
      data-testid="runs-tab"
      style={{ flex: 1, overflowY: "auto", padding: "24px 32px 48px" }}
    >
      <div style={{ maxWidth: 980 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {items.length === 0 && (
            <div
              data-testid="runs-empty"
              style={{
                border: "1.5px dashed var(--border-strong)",
                borderRadius: 14,
                padding: "44px 20px",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  fontSize: 14.5,
                  fontWeight: 700,
                  color: "var(--text)",
                }}
              >
                No runs yet
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: "var(--text-2)",
                  marginTop: 6,
                  lineHeight: 1.5,
                }}
              >
                Press Save &amp; run simulation to create run-001 — every run
                gets its own directory under{" "}
                <span style={{ fontFamily: MONO }}>runs/</span>.
              </div>
            </div>
          )}
          {rows.map((row, index) => (
            <Fragment key={index}>{row}</Fragment>
          ))}
        </div>
      </div>
      <ConfirmModal
        open={deleteTarget !== null}
        title={`Delete run #${deleteTarget ? runNumber(deleteTarget) : ""}?`}
        body={
          <>
            Deletes{" "}
            <span style={{ fontFamily: MONO }}>runs/{deleteTarget}</span> with
            its snapshot and outputs. This cannot be undone.
          </>
        }
        confirmLabel="Delete run"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export default RunsTab;
