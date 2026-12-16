import type { RunListEntry } from "../storage";
import type { RunRequest } from "../store/projects";
import { formatDuration, relativeTime } from "./format";

export type RunItem =
  | { kind: "queued"; request: RunRequest; queueIndex: number }
  | { kind: "run"; entry: RunListEntry };

/** Queue indices refer to the whole queue, even when the active project
 * shows only a subset of requests. */
export function projectRuns(
  runQueue: RunRequest[],
  history: RunListEntry[] | undefined,
  dirName: string | undefined,
): RunItem[] {
  const queued: RunItem[] = runQueue
    .map((request, index) => ({ request, index }))
    .filter(({ request }) => request.dirName === dirName)
    .map(({ request, index }) => ({
      kind: "queued" as const,
      request,
      queueIndex: index,
    }));
  const runs: RunItem[] = (history ?? []).map((entry) => ({
    kind: "run" as const,
    entry,
  }));
  // Queue entries are upcoming — they sit above the history.
  return [...queued, ...runs];
}

export function itemSweepId(item: RunItem): string | undefined {
  return item.kind === "queued"
    ? item.request.sweepId
    : item.entry.meta?.sweepId;
}

/** Start a new header each time the displayed list enters a different sweep. */
export function sweepHeaderAt(
  items: RunItem[],
  index: number,
): string | undefined {
  const current = itemSweepId(items[index]);
  const previous = index > 0 ? itemSweepId(items[index - 1]) : undefined;
  return current && current !== previous ? current : undefined;
}

/**
 * "L = 12 → 18" for the variable a sweep varies (design: the group header
 * reads "Sweep · L = 12 → 18 · 3 runs"). Null when no varying variable can
 * be identified from the group's vars.
 */
export function sweepRangeLabel(group: RunItem[]): string | null {
  const varsOf = (item: RunItem) =>
    item.kind === "queued" ? item.request.vars : item.entry.meta?.vars;
  // Chronological order: run history is newest-first and sits below the queue.
  const seq = [
    ...group.filter((item) => item.kind === "run").reverse(),
    ...group.filter((item) => item.kind === "queued"),
  ]
    .map(varsOf)
    .filter(
      (vars): vars is Record<string, number> =>
        !!vars && Object.keys(vars).length > 0,
    );
  if (seq.length < 2) {
    return null;
  }
  const fmt = (x: number) => String(Number(x.toFixed(3)));
  for (const name of Object.keys(seq[0])) {
    const values = seq.map((vars) => vars[name]);
    if (values.some((value) => value === undefined)) {
      continue;
    }
    if (values.some((value) => value !== values[0])) {
      return `${name} = ${fmt(values[0])} → ${fmt(values[values.length - 1])}`;
    }
  }
  return null;
}

export function varsLabel(
  vars: Record<string, number> | undefined,
): string | null {
  if (!vars || Object.keys(vars).length === 0) {
    return null;
  }
  return Object.entries(vars)
    .map(([name, value]) => `${name} = ${Number(value.toFixed(3))}`)
    .join(", ");
}

export function runSummary(entry: RunListEntry, live: boolean): string {
  const meta = entry.meta;
  if (!meta) {
    return "external run — no metadata recorded";
  }
  if (meta.status === "running") {
    return live
      ? `started ${relativeTime(meta.startedAt)}`
      : "recorded as running";
  }
  if (meta.status === "failed") {
    return meta.error ?? "failed";
  }
  if (meta.status === "interrupted") {
    return "interrupted — partial outputs kept";
  }
  const parts: string[] = [];
  if (meta.stats?.numAtoms) {
    parts.push(`${meta.stats.numAtoms.toLocaleString()} atoms`);
  }
  if (meta.stats?.wallSeconds !== undefined) {
    parts.push(formatDuration(meta.stats.wallSeconds));
  }
  if (meta.stats?.timesteps) {
    parts.push(`${meta.stats.timesteps.toLocaleString()} steps`);
  }
  return parts.length ? parts.join(" · ") : meta.status;
}
