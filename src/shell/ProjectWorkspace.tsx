/**
 * Project workspace (ADR-003 §2): quick-run banner, header (breadcrumb,
 * displayName + dirName/, Running pill, Run split-button with dropdown,
 * project ⋯ menu incl. zip download), the Files | Runs | Notebook tabs, and
 * the per-tab content including the editor and run-detail sub-screens.
 */

import { useState } from "react";
import type { CSSProperties } from "react";
import { Tooltip } from "antd";
import { useStoreActions, useStoreState } from "../hooks";
import type { ActiveProject, Screen } from "../store/projects";
import { useShellUI } from "./ShellContext";
import FilesTab from "./FilesTab";
import EditorScreen from "./EditorScreen";
import RunsTab from "./RunsTab";
import RunDetail from "./RunDetail";
import { ChevronDownIcon, DotsIcon, InfoIcon, PlayIcon } from "./icons";
import { MenuDivider, MenuItem, MONO, Popover, RunningPill } from "./ui";

function useProjectExport() {
  const exportProject = useStoreActions(
    (actions) => actions.projects.exportProject,
  );
  const ui = useShellUI();
  const downloadProject = async (includeRuns: boolean) => {
    try {
      const result = await exportProject({ includeRuns });
      if (!result) {
        return;
      }
      const blob = new Blob([result.bytes.buffer as ArrayBuffer], {
        type: "application/zip",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      ui.notify.error({
        message: "Could not export the project",
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return downloadProject;
}

function projectTabs(active: ActiveProject) {
  const fileCount = active.files.filter(
    (file) => !file.path.startsWith(".atomify") && file.type !== "directory",
  ).length;

  const tabs: {
    key: "files" | "runs" | "notebook";
    label: string;
    count: string | null;
  }[] = [
    { key: "files", label: "Files", count: String(fileCount) },
    { key: "runs", label: "Runs", count: String(active.runs.length) },
  ];
  if (!active.quick) {
    tabs.push({ key: "notebook", label: "Notebook", count: null });
  }

  return tabs;
}

const tabStyle = ({ isActive }: { isActive: boolean }): CSSProperties => {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    padding: "7px 12px",
    border: "none",
    borderBottom: `2px solid ${isActive ? "var(--accent)" : "transparent"}`,
    background: "transparent",
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: 13.5,
    fontWeight: isActive ? 700 : 500,
    color: isActive ? "var(--text)" : "var(--text-2)",
  };
};

function WorkspaceContent({
  screen,
}: {
  screen: Extract<Screen, { name: "project" }>;
}) {
  switch (screen.tab) {
    case "files":
      return screen.filePath ? (
        <EditorScreen filePath={screen.filePath} />
      ) : (
        <FilesTab />
      );
    case "runs":
      return screen.runId ? <RunDetail runId={screen.runId} /> : <RunsTab />;
    case "notebook":
      return null; // Kept mounted by Shell across tab switches.
  }
}

function ProjectWorkspace({
  screen,
}: {
  screen: Screen & { name: "project" };
}) {
  const active = useStoreState((state) => state.projects.active);
  const activeRun = useStoreState((state) => state.projects.activeRun);
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const refreshActive = useStoreActions(
    (actions) => actions.projects.refreshActive,
  );
  const duplicateProject = useStoreActions(
    (actions) => actions.projects.duplicateProject,
  );
  const saveQuickAsProject = useStoreActions(
    (actions) => actions.projects.saveQuickAsProject,
  );
  const ui = useShellUI();

  const [runMenuOpen, setRunMenuOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);

  const downloadProject = useProjectExport();
  if (!active || active.meta.dirName !== screen.dirName) {
    return (
      <div
        data-testid="workspace-loading"
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--text-3)",
          fontSize: 13,
        }}
      >
        Opening project…
      </div>
    );
  }

  const meta = active.meta;
  const running = activeRun?.dirName === meta.dirName;
  const canRun = ui.engineReady && !running;
  const tabs = projectTabs(active);
  const goTab = (tab: "files" | "runs" | "notebook") => {
    setScreen({ name: "project", dirName: meta.dirName, tab });
    void refreshActive();
  };

  return (
    <>
      {/* Header */}
      <div
        data-testid="project-header"
        style={{
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-2)",
          padding: "0 32px",
        }}
      >
        {active.quick && (
          <div
            data-testid="quick-run-banner"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              margin: "8px 0 0",
              padding: "5px 12px",
              borderRadius: 9,
              background: "var(--accent-soft)",
              border: "1px solid var(--accent-line)",
              fontSize: 12.5,
              color: "var(--text)",
            }}
          >
            <span
              style={{ color: "var(--accent)", display: "flex", flexShrink: 0 }}
            >
              <InfoIcon size={13} />
            </span>
            <span style={{ flex: 1 }}>
              This is a quick run — files are temporary and will be discarded.
            </span>
            <button
              onClick={() => void saveQuickAsProject()}
              data-testid="save-as-project"
              className="shell-primary-hover"
              style={{
                padding: "4px 10px",
                borderRadius: 7,
                border: "none",
                background: "var(--accent)",
                color: "var(--on-accent)",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              Save as project
            </button>
          </div>
        )}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            padding: "10px 0 0",
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                minWidth: 0,
              }}
            >
              {/* Breadcrumb inline with the title: one row instead of two. */}
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12,
                  color: "var(--text-3)",
                  flexShrink: 0,
                }}
              >
                <a
                  href="#"
                  data-testid="breadcrumb-projects"
                  onClick={(event) => {
                    event.preventDefault();
                    setScreen({ name: "home" });
                  }}
                  style={{ color: "var(--text-3)" }}
                >
                  Projects
                </a>
                <span>/</span>
              </span>
              <h1
                data-testid="project-title"
                style={{
                  margin: 0,
                  fontSize: 17,
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "var(--text)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {meta.displayName}
              </h1>
              <span
                title="Folder name — what the Jupyter file browser shows. Never changes."
                data-testid="project-dirname"
                style={{
                  fontFamily: MONO,
                  fontSize: 12,
                  color: "var(--text-3)",
                  flexShrink: 0,
                }}
              >
                {meta.dirName}/
              </span>
              {running && <RunningPill />}
            </div>
          </div>
          <div style={{ display: "flex", gap: 9, flexShrink: 0 }}>
            {/* No Share affordance: URL-encoded sharing and embedded mode
                were removed (2026-07-11) — the project zip download/import
                (⋯ menu / New Project upload) is the sharing story until a
                backend exists. */}
            <div style={{ position: "relative", display: "flex" }}>
              <Tooltip title={ui.engineReady ? "" : "Engine loading…"}>
                <button
                  onClick={() => void ui.runProject()}
                  disabled={!canRun}
                  data-testid="run-simulation"
                  className="shell-primary-hover"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "9px 14px",
                    borderRadius: "10px 0 0 10px",
                    border: "none",
                    background: "var(--accent)",
                    color: "var(--on-accent)",
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: canRun ? "pointer" : "not-allowed",
                    opacity: canRun ? 1 : 0.6,
                    fontFamily: "inherit",
                  }}
                >
                  <PlayIcon />
                  Save &amp; run simulation
                </button>
              </Tooltip>
              <button
                onClick={() => setRunMenuOpen((open) => !open)}
                title="Run options"
                data-testid="run-menu-toggle"
                className="shell-primary-hover"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 30,
                  borderRadius: "0 10px 10px 0",
                  border: "none",
                  borderLeft: "1px solid var(--on-accent-divider)",
                  background: "var(--accent)",
                  color: "var(--on-accent)",
                  cursor: "pointer",
                }}
              >
                <ChevronDownIcon />
              </button>
              <Popover
                open={runMenuOpen}
                onClose={() => setRunMenuOpen(false)}
                minWidth={236}
                testId="run-menu"
              >
                <MenuItem
                  label="Save & run simulation"
                  hint="uses current variable values"
                  testId="run-menu-run"
                  onClick={() => {
                    setRunMenuOpen(false);
                    void ui.runProject();
                  }}
                />
                <MenuItem
                  label="Sweep variables…"
                  hint="one run per value, run sequentially"
                  testId="run-menu-sweep"
                  onClick={() => {
                    setRunMenuOpen(false);
                    ui.openNewRun();
                  }}
                />
                <MenuDivider />
                <MenuItem
                  label="Choose input script…"
                  testId="run-menu-choose-input"
                  onClick={() => {
                    setRunMenuOpen(false);
                    ui.openNewRun({ choosingInput: true });
                  }}
                />
              </Popover>
            </div>
            {!active.quick && (
              <div style={{ position: "relative" }}>
                <button
                  onClick={() => setProjectMenuOpen((open) => !open)}
                  title="Project actions"
                  data-testid="project-menu-toggle"
                  className="shell-hoverable shell-hoverable-text"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border-strong)",
                    background: "transparent",
                    color: "var(--text-2)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <DotsIcon />
                </button>
                <Popover
                  open={projectMenuOpen}
                  onClose={() => setProjectMenuOpen(false)}
                  testId="project-menu"
                >
                  <MenuItem
                    label="Rename…"
                    testId="project-menu-rename"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      ui.openRename();
                    }}
                  />
                  <MenuItem
                    label="Duplicate"
                    hint="copies files + notebook, not runs"
                    testId="project-menu-duplicate"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      void duplicateProject();
                    }}
                  />
                  <MenuDivider />
                  <MenuItem
                    label="Download project"
                    hint="zip of the working tree + notebook"
                    testId="project-menu-download"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      void downloadProject(false);
                    }}
                  />
                  <MenuItem
                    label="Download with runs"
                    hint="includes the runs/ history"
                    testId="project-menu-download-runs"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      void downloadProject(true);
                    }}
                  />
                  <MenuDivider />
                  <MenuItem
                    label="Delete project…"
                    danger
                    testId="project-menu-delete"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      ui.openDeleteProject(meta.dirName);
                    }}
                  />
                </Popover>
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => goTab(tab.key)}
              style={tabStyle({ isActive: screen.tab === tab.key })}
              data-testid={`tab-${tab.key}`}
            >
              {tab.label}
              {tab.count !== null && (
                <span
                  style={{
                    padding: "1px 7px",
                    borderRadius: "var(--radius-pill)",
                    background: "var(--chip)",
                    color: "var(--text-3)",
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <WorkspaceContent screen={screen} />
    </>
  );
}

export default ProjectWorkspace;
