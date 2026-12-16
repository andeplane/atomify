import type { ReactNode } from "react";
import type { RunListEntry, RunMeta } from "../storage";
import { relativeTime, runNumber } from "./format";
import {
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  FolderOutlineIcon,
  MinusCircleIcon,
  TrashIcon,
  WarningIcon,
  XIcon,
} from "./icons";
import { Chip, MONO, PulseDot, RowIconButton } from "./ui";

import { type RunItem, varsLabel, runSummary } from "./runList";

function statusIcon(status: RunMeta["status"] | "queued" | "external"): {
  bg: string;
  color: string;
  icon: ReactNode;
} {
  switch (status) {
    case "running":
      return {
        bg: "var(--good-soft)",
        color: "var(--good)",
        icon: <PulseDot size={8} />,
      };
    case "completed":
      return { bg: "var(--chip)", color: "var(--text-2)", icon: <CheckIcon /> };
    case "failed":
      return {
        bg: "var(--bad-soft)",
        color: "var(--bad)",
        icon: <XIcon size={13} />,
      };
    case "queued":
      return {
        bg: "var(--chip)",
        color: "var(--text-3)",
        icon: <ClockIcon size={14} />,
      };
    case "canceled":
      return {
        bg: "var(--chip)",
        color: "var(--text-3)",
        icon: <MinusCircleIcon />,
      };
    case "interrupted":
      return {
        bg: "var(--chip)",
        color: "var(--warn)",
        icon: <WarningIcon size={14} />,
      };
    case "external":
      return {
        bg: "var(--chip)",
        color: "var(--text-3)",
        icon: <FolderOutlineIcon />,
      };
  }
}

function StatusBadge({ icon }: { icon: ReturnType<typeof statusIcon> }) {
  return (
    <span
      style={{
        width: 30,
        height: 30,
        borderRadius: "50%",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: icon.bg,
        color: icon.color,
      }}
    >
      {icon.icon}
    </span>
  );
}

function ScriptLabel({
  script,
  params,
}: {
  script: string;
  params: string | null;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        minWidth: 0,
      }}
    >
      <span
        style={{
          fontFamily: MONO,
          fontSize: 12.5,
          fontWeight: 600,
          color: "var(--text)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {script}
      </span>
      {params && (
        <Chip accent mono>
          {params}
        </Chip>
      )}
    </div>
  );
}

export function QueuedRun({
  item,
}: {
  item: Extract<RunItem, { kind: "queued" }>;
}) {
  const icon = statusIcon("queued");
  const params = varsLabel(item.request.vars);
  return (
    <div
      data-testid={`queued-run-${item.queueIndex}`}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "15px 20px",
        borderRadius: 14,
        border: "1px dashed var(--border-strong)",
        background: "var(--surface)",
        opacity: 0.75,
      }}
    >
      <StatusBadge icon={icon} />
      <div style={{ width: 64, flexShrink: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: "var(--text-3)" }}>
          queued
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <ScriptLabel script={item.request.inputScript} params={params} />
        <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 2 }}>
          starts when the current run finishes
        </div>
      </div>
    </div>
  );
}

interface Progress {
  runTimesteps: number;
  percent: number;
}
function LiveProgress({ runTimesteps, percent }: Progress) {
  return (
    <div style={{ width: 180, flexShrink: 0 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11,
          color: "var(--text-2)",
          marginBottom: 5,
        }}
      >
        <span>step {runTimesteps.toLocaleString()}</span>
        <span>{percent}%</span>
      </div>
      <div
        style={{
          height: 5,
          borderRadius: "var(--radius-pill)",
          background: "var(--border-strong)",
          overflow: "hidden",
        }}
      >
        <div
          data-testid="run-progress-bar"
          style={{
            width: `${percent}%`,
            height: "100%",
            borderRadius: "var(--radius-pill)",
            background: "var(--good)",
          }}
        />
      </div>
    </div>
  );
}

interface HistoryRunProps {
  entry: RunListEntry;
  progress?: Progress;
  onOpen: () => void;
  onDelete: () => void;
}
export function HistoryRun({
  entry,
  progress,
  onOpen,
  onDelete,
}: HistoryRunProps) {
  const meta = entry.meta;
  const live = progress !== undefined;
  const status = meta ? meta.status : "external";
  const icon = statusIcon(status);
  const params = varsLabel(meta?.vars);
  return (
    <div
      onClick={onOpen}
      data-testid={`run-row-${entry.runId}`}
      className="shell-card-hover"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "15px 20px",
        borderRadius: 14,
        border: "1px solid var(--border)",
        background: "var(--surface)",
        cursor: "pointer",
      }}
    >
      <StatusBadge icon={icon} />
      <div style={{ width: 64, flexShrink: 0 }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 800,
            color: "var(--text)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          #{runNumber(entry.runId)}
        </div>
        <div style={{ fontSize: 11.5, color: "var(--text-3)" }}>
          {relativeTime(entry.lastModified)}
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <ScriptLabel
          script={meta?.inputScript ?? entry.runId}
          params={params}
        />
        <div
          style={{
            fontSize: 12,
            color: status === "failed" ? "var(--bad)" : "var(--text-2)",
            marginTop: 2,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {runSummary(entry, live)}
        </div>
      </div>
      {progress && <LiveProgress {...progress} />}
      <div
        style={{
          width: 130,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 12,
          color: "var(--text-2)",
        }}
      >
        <FolderOutlineIcon />
        <span style={{ fontFamily: MONO }}>runs/{entry.runId}</span>
      </div>
      {!live && (
        <span onClick={(event) => event.stopPropagation()}>
          <RowIconButton
            title="Delete run…"
            hover="shell-icon-hover-bad"
            data-testid={`delete-run-${entry.runId}`}
            onClick={onDelete}
          >
            <TrashIcon />
          </RowIconButton>
        </span>
      )}
      <span style={{ color: "var(--text-3)", display: "flex", flexShrink: 0 }}>
        <ChevronRightIcon />
      </span>
    </div>
  );
}
