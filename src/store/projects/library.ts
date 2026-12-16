/**
 * Project lifecycle on top of the storage layer: listing the library,
 * opening/refreshing the active project, and create, rename, duplicate,
 * delete and save-quick-run-as-project.
 */

import { thunk } from "easy-peasy";
import {
  listRuns,
  reconcileRuns,
  RUNS_DIR,
  type ProjectStorage,
  type ProjectMeta,
} from "../../storage";
import { projectAnalysisNotebook } from "../../utils/AnalyzeNotebook";
import { track } from "../../utils/metrics";
import {
  copyTree,
  isScriptFile,
  isStaleExampleCopy,
  storageFor,
} from "./helpers";
import type {
  ProjectsModel,
  CreateProjectPayload,
  ActiveProject,
} from "./types";

async function findProject(
  storage: ProjectStorage,
  { dirName, quick }: { dirName: string; quick: boolean },
) {
  const metas = await storage.listProjects();
  let meta = metas.find((m) => m.dirName === dirName);
  if (!meta) return;
  if (!quick && isStaleExampleCopy(meta)) {
    // One-time migration: rewritten on disk, so the next open is a no-op.
    // Only metrics depend on it, so a failed write must not block opening.
    try {
      meta = await storage.updateProjectMeta(dirName, {
        source: { type: "duplicate" },
      });
    } catch (error) {
      console.warn("Could not migrate stale example source", error);
    }
  }
  return meta;
}

// Fetch lazy files before creating the project. A failed download must leave no project.
async function loadFiles(sources: CreateProjectPayload["files"]) {
  const files: { fileName: string; content: string }[] = [];
  for (const file of sources) {
    let content = file.content;
    if (content === undefined && file.url) {
      const response = await fetch(file.url);
      if (!response.ok) {
        throw new Error(
          `Could not download ${file.fileName} (HTTP ${response.status}).`,
        );
      }
      content = await response.text();
    }
    files.push({ fileName: file.fileName, content: content ?? "" });
  }

  return files;
}

async function createProjectFiles(
  storage: ProjectStorage,
  payload: CreateProjectPayload,
) {
  const files = await loadFiles(payload.files);
  const scripts = files.filter((f) =>
    isScriptFile(f.fileName, payload.inputScript),
  );
  const inputScript =
    payload.inputScript ??
    (scripts.length === 1 ? scripts[0].fileName : undefined);

  const meta = await storage.createProject({
    displayName: payload.displayName,
    color: payload.color,
    source: payload.source,
    inputScript,
  });
  for (const file of files) {
    await storage.write(meta.dirName, file.fileName, file.content);
  }
  // A starter notebook that shares the project filesystem — generated once,
  // owned by the user afterwards. Curated notebooks (uploaded/example) win.
  const hasNotebook = files.some((f) => f.fileName.endsWith(".ipynb"));
  if (!hasNotebook) {
    await storage.write(
      meta.dirName,
      "analysis.ipynb",
      JSON.stringify(projectAnalysisNotebook(meta)),
    );
  }

  return { meta, inputScript };
}

interface ProjectLocation {
  storage: ProjectStorage;
  dirName: ProjectMeta["dirName"];
}

/** Preserve binary content and nested directories, keeping the destination's
 * fresh project identity. Duplicates skip runs, saved quick projects keep them. */
async function copyProjectFiles(
  from: ProjectLocation,
  to: ProjectLocation,
  { includeRuns }: { includeRuns: boolean },
) {
  for (const entry of await from.storage.list(from.dirName)) {
    if (entry.path === ".atomify" || (!includeRuns && entry.path === RUNS_DIR))
      continue;
    if (entry.type === "directory") {
      await copyTree(
        from.storage,
        from.dirName,
        to.storage,
        to.dirName,
        entry.path,
      );
    } else {
      const data = await from.storage.read(from.dirName, entry.path);
      await to.storage.write(to.dirName, entry.path, data);
    }
  }
}

async function readProjectContents(
  storage: ProjectStorage,
  meta: ActiveProject["meta"],
  activeRun: ProjectsModel["activeRun"],
  notify?: (message: string) => void,
) {
  const owned = new Set(activeRun ? [activeRun.runId] : []);
  const interrupted = await reconcileRuns(storage, meta.dirName, owned);
  if (interrupted.length) {
    notify?.(
      `${interrupted.length} interrupted ${interrupted.length === 1 ? "run" : "runs"} found in ${meta.displayName}.`,
    );
  }
  const [files, runs] = await Promise.all([
    storage.list(meta.dirName),
    listRuns(storage, meta.dirName),
  ]);
  return { files, runs };
}

export const libraryThunks: Pick<
  ProjectsModel,
  | "initialize"
  | "openProject"
  | "refreshActive"
  | "createProject"
  | "renameProject"
  | "duplicateProject"
  | "deleteProject"
  | "saveQuickAsProject"
> = {
  initialize: thunk(async (actions, _, { injections }) => {
    actions.setProjects(await injections.libraryStorage.listProjects());
  }),

  openProject: thunk(
    async (actions, { dirName, quick = false, tab }, helpers) => {
      const storage = storageFor(helpers.injections, quick);
      const meta = await findProject(storage, { dirName, quick });
      if (!meta) {
        actions.setNotice(`Project ${dirName} was not found.`);
        return;
      }
      const { files, runs } = await readProjectContents(
        storage,
        meta,
        helpers.getState().activeRun,
        actions.setNotice,
      );
      actions.clearFileContents();
      actions.setActive({ meta, quick, files, runs });
      actions.setScreen({
        name: "project",
        dirName,
        tab: tab ?? (runs.length ? "runs" : "files"),
      });
      // No dirName in metrics — it is user content (PII policy).
      track("Project.Open", { quick, runCount: runs.length });
    },
  ),

  refreshActive: thunk(async (actions, _, { getState, injections }) => {
    const active = getState().active;
    if (!active) {
      return;
    }
    const storage = storageFor(injections, active.quick);
    const { files, runs } = await readProjectContents(
      storage,
      active.meta,
      getState().activeRun,
    );
    actions.setActive({ ...active, files, runs });
  }),

  createProject: thunk(async (actions, payload, helpers) => {
    const storage = storageFor(helpers.injections, payload.quick ?? false);

    const { meta, inputScript } = await createProjectFiles(storage, payload);
    if (!payload.quick) {
      const projects = await helpers.injections.libraryStorage.listProjects();
      actions.setProjects(projects);
    }
    track("Project.New", { source: payload.source?.type });
    await actions.openProject({
      dirName: meta.dirName,
      quick: payload.quick ?? false,
      tab: "files",
    });
    if (payload.autoStart && inputScript) {
      await actions.startRuns([
        { inputScript, vars: {}, useKokkos: false, threads: 1 },
      ]);
    }
    return meta;
  }),

  renameProject: thunk(
    async (actions, displayName, { getState, injections }) => {
      const active = getState().active;
      if (!active) {
        return;
      }
      const storage = storageFor(injections, active.quick);
      const meta = await storage.updateProjectMeta(active.meta.dirName, {
        displayName,
      });
      actions.patchActiveMeta(meta);
      track("Project.Rename", {});
    },
  ),

  duplicateProject: thunk(async (actions, _, { getState, injections }) => {
    const active = getState().active;
    if (!active) {
      return;
    }
    // Edits still in the debounce buffer belong in the copy.
    await actions.flushPendingSaves();
    const storage = storageFor(injections, active.quick);
    // Remember the source before createProject switches the active project
    // to the copy.
    const sourceDirName = active.meta.dirName;
    const meta = await actions.createProject({
      displayName: `${active.meta.displayName} (copy)`,
      color: active.meta.color,
      // A duplicate is a fork the user intends to change: dropping the
      // example identity makes the copy's runs report its own dir name in
      // metrics instead of the original example forever (#394), and the
      // explicit "duplicate" source keeps Project.New's breakdown honest
      // (undefined would look like a blank creation).
      source: { type: "duplicate" },
      inputScript: active.meta.inputScript,
      files: [],
    });
    // Working tree (nested directories included) + notebook, no runs and a
    // fresh .atomify identity (ADR-003 §5). Copy contents directly so binary
    // files survive (a text-only detour through CreateProjectPayload would
    // empty them); the copied notebook overwrites the template createProject
    // generated.
    await copyProjectFiles(
      { storage, dirName: sourceDirName },
      { storage: injections.libraryStorage, dirName: meta.dirName },
      { includeRuns: false },
    );
    track("Project.Duplicate", {});
    await actions.refreshActive();
  }),

  deleteProject: thunk(async (actions, dirName, { getState, injections }) => {
    const activeRun = getState().activeRun;
    if (activeRun && activeRun.dirName === dirName) {
      actions.setNotice("This project has a run in progress — stop it first.");
      return;
    }
    await injections.libraryStorage.deleteProject(dirName);
    track("Project.Delete", {});
    actions.setProjects(await injections.libraryStorage.listProjects());
    if (getState().active?.meta.dirName === dirName) {
      actions.setActive(undefined);
      actions.setScreen({ name: "home" });
    }
  }),

  saveQuickAsProject: thunk(async (actions, _, helpers) => {
    const active = helpers.getState().active;
    if (!active?.quick) {
      return;
    }
    await actions.flushPendingSaves();
    const { scratchStorage, libraryStorage } = helpers.injections;
    const meta = await libraryStorage.createProject({
      displayName: active.meta.displayName.replace(/^Quick run — /, ""),
      color: active.meta.color,
      source: active.meta.source,
      inputScript: active.meta.inputScript,
    });
    // Everything materializes: working tree AND completed runs (ADR-003).
    await copyProjectFiles(
      { storage: scratchStorage, dirName: active.meta.dirName },
      { storage: libraryStorage, dirName: meta.dirName },
      { includeRuns: true },
    );
    actions.setProjects(await libraryStorage.listProjects());
    track("Project.SavedFromQuickRun", {});
    await actions.openProject({ dirName: meta.dirName });
  }),
};
