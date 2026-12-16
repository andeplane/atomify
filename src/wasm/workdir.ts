import type { LammpsModule } from "lammps.js";
import type { WorkdirFile } from "./workerMessages";

type FileSystem = LammpsModule["FS"];

function readFileBytes(fs: FileSystem, path: string): ArrayBuffer {
  // MEMFS may return a heap subarray. Never transfer its backing buffer.
  // The declared overload only covers UTF-8, not raw bytes.
  const data = fs.readFile(path) as unknown as Uint8Array | string;
  return typeof data === "string"
    ? new TextEncoder().encode(data).buffer
    : new Uint8Array(data).buffer;
}

function* filesUnder(
  fs: FileSystem,
  dir: string,
): Generator<{ path: string; size: number }> {
  for (const entry of fs.readdir(dir)) {
    if (entry === "." || entry === "..") continue;
    const path = `${dir}/${entry}`;
    const { mode, size } = fs.stat(path);
    if (fs.isDir(mode)) yield* filesUnder(fs, path);
    else yield { path, size };
  }
}

/** Read only MEMFS here. Calling compiled wasm while suspended is unsafe.
 * Mid-run callers cap file sizes, the final snapshot includes everything.
 */
export function snapshotWorkdir(
  fs: FileSystem | undefined,
  dir: string,
  maxBytes?: number,
) {
  const files: WorkdirFile[] = [];
  const skipped: { path: string; size: number }[] = [];
  if (!fs?.analyzePath(dir).exists) return { files, skipped };
  const base = dir.replace(/\/+$/, "");
  for (const entry of filesUnder(fs, base)) {
    const path = entry.path.slice(base.length + 1);
    if (maxBytes !== undefined && entry.size > maxBytes)
      skipped.push({ path, size: entry.size });
    else files.push({ path, bytes: readFileBytes(fs, entry.path) });
  }
  return { files, skipped };
}
