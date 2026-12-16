import { describe, expect, it, vi } from "vitest";
import type { LammpsModule } from "lammps.js";
import { snapshotWorkdir } from "./workdir";

function fileSystem() {
  const heap = Uint8Array.of(10, 20, 30, 40);
  const data: Record<string, Uint8Array | string> = {
    "/run/dir/file": heap.subarray(1, 3),
    "/run/log": "log",
  };
  const readFile = vi.fn((path: string) => data[path]);
  const fs = {
    analyzePath: () => ({ exists: true }),
    readdir: (path: string) =>
      path === "/run" ? [".", "..", "dir", "log"] : ["file"],
    stat: (path: string) => ({
      mode: path === "/run/dir",
      size: data[path]?.length ?? 0,
    }),
    isDir: (mode: boolean) => mode,
    readFile,
  } as unknown as LammpsModule["FS"];
  return { heap, readFile, fs };
}

describe("worker workdir snapshots", () => {
  it("copies nested files without reading over-limit files or retaining heap views", () => {
    const { heap, readFile, fs } = fileSystem();
    const { files, skipped } = snapshotWorkdir(fs, "/run/", 2);
    expect(skipped).toEqual([{ path: "log", size: 3 }]);
    expect(readFile.mock.calls).toEqual([["/run/dir/file"]]);
    heap.fill(0);
    expect(files).toEqual([
      { path: "dir/file", bytes: Uint8Array.of(20, 30).buffer },
    ]);
  });

  it("includes text and large files in an uncapped snapshot", () => {
    const { files, skipped } = snapshotWorkdir(fileSystem().fs, "/run");
    expect(skipped).toEqual([]);
    expect(files.map((file) => file.path)).toEqual(["dir/file", "log"]);
    expect(new TextDecoder().decode(files[1].bytes)).toBe("log");
  });

  it("handles requests before the engine has loaded", () => {
    expect(snapshotWorkdir(undefined, "/run")).toEqual({
      files: [],
      skipped: [],
    });
  });
});
