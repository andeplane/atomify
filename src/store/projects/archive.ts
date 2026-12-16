/** Zip export and import of a whole project tree. */

import { thunk, type Actions } from "easy-peasy";
import { unzipSync, zipSync } from "fflate";
import type { ProjectMeta, ProjectStorage } from "../../storage";
import {
  bytesToWriteContent,
  RUNS_DIR,
  validateRelativePath,
} from "../../storage";
import { track } from "../../utils/metrics";
import { isScriptFile, storageFor } from "./helpers";
import type { ActiveProject, ProjectsModel, StoreInjections } from "./types";

type ArchiveFiles = Map<string, Uint8Array>;

async function exportEntries(
  storage: ProjectStorage,
  project: ActiveProject,
  options: { includeRuns: boolean },
) {
  const { dirName } = project.meta;
  const entries: Record<string, Uint8Array> = {};
  const encoder = new TextEncoder();
  async function walk(subdir?: string): Promise<void> {
    for (const entry of await storage.list(dirName, subdir)) {
      if (entry.type === "directory") {
        // Paths are project-relative, so only the top-level runs/ is optional.
        if (options.includeRuns || entry.path !== RUNS_DIR)
          await walk(entry.path);
        continue;
      }
      const content = await storage.read(dirName, entry.path);
      entries[entry.path] =
        typeof content === "string" ? encoder.encode(content) : content;
    }
  }
  await walk();
  return entries;
}

function unpack(zip: Uint8Array): ArchiveFiles {
  const files = new Map(
    Object.entries(unzipSync(zip)).filter(
      ([path]) => path && !path.endsWith("/") && !path.includes("__MACOSX/"),
    ),
  );
  if (!files.size) throw new Error("The zip contains no files.");

  // Zipping a folder adds one common directory around the exported files.
  const paths = [...files.keys()];
  const root = paths[0].slice(0, paths[0].indexOf("/") + 1);
  if (!root || !paths.every((path) => path.startsWith(root))) return files;
  return new Map(
    [...files].map(([path, bytes]) => [path.slice(root.length), bytes]),
  );
}

function metadata(files: ArchiveFiles): Partial<ProjectMeta> {
  const bytes = files.get(".atomify/project.json");
  if (!bytes) return {};
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as Partial<ProjectMeta>;
  } catch {
    // Ordinary archives may contain files that aren't Atomify metadata.
    return {};
  }
}

function payloadFiles(files: ArchiveFiles): ArchiveFiles {
  const payload = new Map<string, Uint8Array>();
  for (const [path, bytes] of files) {
    // Regenerate the project identity, retaining nested .atomify/run.json files.
    if (path.startsWith(".atomify/")) continue;
    // Validate *after* removing any enclosing folder and before creating or
    // writing a project. A bad entry must never leave a partial import.
    try {
      validateRelativePath(path);
    } catch (error) {
      throw new Error(
        `The zip contains an entry that cannot be imported ("${path}"): ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
    payload.set(path, bytes);
  }
  return payload;
}

function inputScriptFor(payload: ArchiveFiles, meta: Partial<ProjectMeta>) {
  if (meta.inputScript && payload.has(meta.inputScript))
    return meta.inputScript;
  const scripts = [...payload.keys()].filter(
    (path) => !path.startsWith(`${RUNS_DIR}/`) && isScriptFile(path),
  );
  return scripts.length === 1 ? scripts[0] : undefined;
}

async function writePayload(
  payload: ArchiveFiles,
  destination: { dirName: string; quick: boolean },
  actions: Actions<ProjectsModel>,
  injections: StoreInjections,
) {
  const { dirName, quick } = destination;
  const storage = storageFor(injections, quick);
  for (const [path, bytes] of payload) {
    try {
      await storage.write(dirName, path, bytesToWriteContent(path, bytes));
    } catch (error) {
      // A half-imported project must not stay in the library looking complete.
      await storage.deleteProject(dirName).catch(() => {});
      if (!quick)
        actions.setProjects(await injections.libraryStorage.listProjects());
      actions.setActive(undefined);
      actions.setScreen({ name: "home" });
      throw new Error(
        `Import failed at "${path}": ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  }
}

export const archiveThunks: Pick<
  ProjectsModel,
  "exportProject" | "importProject"
> = {
  exportProject: thunk(async (actions, options, { getState, injections }) => {
    const active = getState().active;
    if (!active) return null;
    // Edits still in the debounce buffer belong in the zip.
    await actions.flushPendingSaves();
    const entries = await exportEntries(
      storageFor(injections, active.quick),
      active,
      options,
    );
    track("Project.Export", {
      includeRuns: options.includeRuns,
      fileCount: Object.keys(entries).length,
    });
    return { fileName: `${active.meta.dirName}.zip`, bytes: zipSync(entries) };
  }),

  importProject: thunk(
    async (
      actions,
      { zip, displayName, color, quick = false },
      { injections },
    ) => {
      const files = unpack(zip);
      const defaults = metadata(files);
      const payload = payloadFiles(files);
      const meta = await actions.createProject({
        displayName:
          displayName?.trim() ||
          defaults.displayName?.trim() ||
          "Imported project",
        color: color ?? defaults.color,
        source: { type: "upload" },
        inputScript: inputScriptFor(payload, defaults),
        files: [],
        quick,
      });
      await writePayload(
        payload,
        { dirName: meta.dirName, quick },
        actions,
        injections,
      );
      track("Project.Import", {
        fileCount: payload.size,
        hasRuns: [...payload.keys()].some((path) =>
          path.startsWith(`${RUNS_DIR}/`),
        ),
      });
      await actions.refreshActive();
      return meta;
    },
  ),
};
