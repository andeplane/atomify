/**
 * Global sidebar (ADR-003 §2): Home, Example library, the PROJECTS list with
 * color dots + running pulse, New project, and a footer with the theme
 * toggle, Settings, and the engine-loading chip (loading never blocks
 * browsing — ADR-003 §6). Collapsible to a narrow icon rail (persisted) so
 * the simulation gets the horizontal room.
 */

import { useState } from "react";
import type { CSSProperties } from "react";
import { useStoreActions, useStoreState } from "../hooks";
import type { ThemeName } from "../store/settings";
import { track } from "../utils/metrics";
import { useShellUI } from "./ShellContext";
import {
  AtomLogo,
  ChevronRightIcon,
  MoonIcon,
  SlidersIcon,
  SunIcon,
} from "./icons";
import AboutModal from "./modals/AboutModal";
import {
  type SidebarSectionProps,
  engineChipStyle,
  settingsButtonStyle,
} from "./sidebarStyles";
import { PulseDot } from "./ui";
import { ProjectNavigation, SupportLinks } from "./SidebarNavigation";

/** Persisted collapse choice — the rail should survive reloads. */
const SIDEBAR_COLLAPSED_KEY = "atomify_sidebar_collapsed";

function SidebarHeader({
  collapsed,
  toggleCollapsed,
}: SidebarSectionProps & { toggleCollapsed: () => void }) {
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const collapseButton = (
    <button
      onClick={toggleCollapsed}
      title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      aria-expanded={!collapsed}
      data-testid="sidebar-collapse"
      className="shell-hoverable shell-hoverable-text"
      style={{
        width: 24,
        height: 24,
        borderRadius: 7,
        border: "none",
        background: "transparent",
        color: "var(--text-3)",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transform: collapsed ? "none" : "rotate(180deg)",
        flexShrink: 0,
      }}
    >
      <ChevronRightIcon size={15} />
    </button>
  );

  return (
    <div
      style={{
        display: "flex",
        flexDirection: collapsed ? "column" : "row",
        alignItems: "center",
        gap: collapsed ? 6 : 11,
        padding: collapsed ? "16px 0 10px" : "20px 18px 16px",
      }}
    >
      <div
        onClick={() => setScreen({ name: "home" })}
        data-testid="sidebar-logo"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 11,
          cursor: "pointer",
          minWidth: 0,
          flex: collapsed ? undefined : 1,
        }}
      >
        <AtomLogo />
        {!collapsed && (
          <span
            style={{
              fontWeight: 800,
              fontSize: 17,
              letterSpacing: "-0.02em",
              color: "var(--text)",
            }}
          >
            Atomify
          </span>
        )}
      </div>
      {collapseButton}
    </div>
  );
}

function EngineStatus({ collapsed }: SidebarSectionProps) {
  const engineError = useStoreState((state) => state.app.engineError);
  const status = useStoreState((state) => state.app.status);

  const percent = status ? ` ${Math.ceil(100 * status.progress)}%` : "";
  const label = engineError
    ? `Engine unavailable: ${engineError}`
    : `Engine loading…${percent}`;
  return (
    <div
      data-testid={engineError ? "engine-error-chip" : "engine-loading-chip"}
      role={engineError ? "alert" : "status"}
      title={collapsed ? label : undefined}
      aria-label={collapsed && engineError ? label : undefined}
      style={engineChipStyle({ collapsed })}
    >
      {engineError ? <span aria-hidden="true">!</span> : <PulseDot size={7} />}
      {!collapsed && <span style={{ flex: 1 }}>{label}</span>}
    </div>
  );
}

interface ThemeControlsProps extends SidebarSectionProps {
  theme: ThemeName;
  changeTheme: (next: ThemeName) => void;
}

function ThemeControls({ collapsed, theme, changeTheme }: ThemeControlsProps) {
  const themeButtonStyle = (mode: "dark" | "light"): CSSProperties => ({
    width: 30,
    height: 28,
    borderRadius: 7,
    border: "none",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: theme === mode ? "var(--accent)" : "transparent",
    color: theme === mode ? "var(--on-accent)" : "var(--text-3)",
  });

  return collapsed ? (
    <button
      onClick={() => changeTheme(theme === "dark" ? "light" : "dark")}
      title={theme === "dark" ? "Switch to light" : "Switch to dark"}
      data-testid="theme-flip"
      className="shell-hoverable shell-hoverable-text"
      style={{
        width: 30,
        height: 28,
        borderRadius: 7,
        border: "none",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "transparent",
        color: "var(--text-3)",
      }}
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  ) : (
    <div
      style={{
        display: "flex",
        background: "var(--surface-2)",
        borderRadius: 9,
        padding: 3,
        gap: 2,
      }}
    >
      <button
        onClick={() => changeTheme("dark")}
        title="Dark"
        data-testid="theme-dark"
        style={themeButtonStyle("dark")}
      >
        <MoonIcon />
      </button>
      <button
        onClick={() => changeTheme("light")}
        title="Light"
        data-testid="theme-light"
        style={themeButtonStyle("light")}
      >
        <SunIcon />
      </button>
    </div>
  );
}

function SidebarFooter({ collapsed }: SidebarSectionProps) {
  const theme = useStoreState((state) => state.settings.theme);
  const setTheme = useStoreActions((actions) => actions.settings.setTheme);
  const changeTheme = (next: ThemeName) => {
    track("Theme.Change", { theme: next });
    setTheme(next);
  };
  const ui = useShellUI();
  return (
    <div
      style={{
        padding: collapsed ? "12px 10px" : 12,
        borderTop: "1px solid var(--border)",
        display: "flex",
        flexDirection: collapsed ? "column" : "row",
        gap: 8,
        alignItems: "center",
      }}
    >
      <ThemeControls
        collapsed={collapsed}
        theme={theme}
        changeTheme={changeTheme}
      />
      <button
        onClick={() => ui.openSettings()}
        data-testid="sidebar-settings"
        title={collapsed ? "Settings" : undefined}
        className="shell-hoverable shell-hoverable-text"
        style={settingsButtonStyle({ collapsed })}
      >
        <SlidersIcon />
        {!collapsed && "Settings"}
      </button>
    </div>
  );
}
const Sidebar = () => {
  const screen = useStoreState((state) => state.projects.screen);
  const setScreen = useStoreActions((actions) => actions.projects.setScreen);
  const ui = useShellUI();
  const [aboutOpen, setAboutOpen] = useState(false);

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleCollapsed = () =>
    setCollapsed((previous) => {
      const next = !previous;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // best effort
      }
      return next;
    });

  return (
    <aside
      data-testid="sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      style={{
        width: collapsed ? 64 : 252,
        flexShrink: 0,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "var(--surface)",
        borderRight: "1px solid var(--border)",
      }}
    >
      <SidebarHeader collapsed={collapsed} toggleCollapsed={toggleCollapsed} />

      <ProjectNavigation
        collapsed={collapsed}
        screen={screen.name}
        navigate={(name) => setScreen({ name })}
        createProject={() => ui.openNewProject()}
      />

      {!ui.engineReady && <EngineStatus collapsed={collapsed} />}

      <SupportLinks
        collapsed={collapsed}
        openAbout={() => setAboutOpen(true)}
        startTour={() => ui.startTour()}
      />

      <SidebarFooter collapsed={collapsed} />
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </aside>
  );
};

export default Sidebar;
