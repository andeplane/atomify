import type { CSSProperties, ReactNode } from "react";
import { useStoreActions, useStoreState } from "../hooks";
import type { Screen } from "../store/projects";
import { track } from "../utils/metrics";
import {
  CompassIcon,
  GridIcon,
  HelpIcon,
  HomeIcon,
  InfoIcon,
  PlusIcon,
} from "./icons";
import { AUTHOR_NAME, AUTHOR_URL } from "./modals/AboutModal";
import { HELP_URL } from "./helpUrl";
import {
  type SidebarSectionProps,
  projectButtonStyle,
  projectsListStyle,
} from "./sidebarStyles";
import { ColorDot, PulseDot } from "./ui";

const navButtonStyle = ({
  active,
  collapsed,
}: SidebarSectionProps & { active: boolean }): CSSProperties => ({
  display: "flex",
  alignItems: "center",
  justifyContent: collapsed ? "center" : "flex-start",
  gap: collapsed ? 0 : 11,
  width: "100%",
  padding: collapsed ? "9px 0" : "8px 12px",
  borderRadius: "var(--radius)",
  border: "none",
  cursor: "pointer",
  background: active ? "var(--accent-soft)" : "transparent",
  color: active ? "var(--accent)" : "var(--text-2)",
  fontWeight: active ? 700 : 500,
  fontSize: 13.5,
  fontFamily: "inherit",
  textAlign: "left",
});

const NavButton = ({
  active,
  collapsed,
  onClick,
  icon,
  label,
  testId,
}: {
  active: boolean;
  collapsed: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  testId?: string;
}) => (
  <button
    onClick={onClick}
    data-testid={testId}
    title={collapsed ? label : undefined}
    className={active ? undefined : "shell-hoverable"}
    style={navButtonStyle({ active, collapsed })}
  >
    {icon}
    {!collapsed && label}
  </button>
);

const sectionLabelStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.07em",
  color: "var(--text-3)",
};

/**
 * A NavButton look-alike that is a real link, so it opens in a new tab and
 * middle-click / "copy link" work as users expect.
 */
const NavLink = ({
  href,
  collapsed,
  onClick,
  icon,
  label,
  testId,
}: {
  href: string;
  collapsed: boolean;
  onClick?: () => void;
  icon: ReactNode;
  label: string;
  testId?: string;
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    onClick={onClick}
    data-testid={testId}
    title={collapsed ? label : "Opens the documentation in a new tab"}
    className="shell-hoverable"
    style={{
      ...navButtonStyle({ active: false, collapsed }),
      textDecoration: "none",
    }}
  >
    {icon}
    {!collapsed && label}
  </a>
);

function SidebarProjects({ collapsed }: SidebarSectionProps) {
  const screen = useStoreState((state) => state.projects.screen);
  const projects = useStoreState((state) => state.projects.projects);
  const activeRun = useStoreState((state) => state.projects.activeRun);
  const openProject = useStoreActions(
    (actions) => actions.projects.openProject,
  );
  return (
    <>
      {projects.map((project) => {
        const active =
          screen.name === "project" && screen.dirName === project.dirName;
        const running = activeRun?.dirName === project.dirName;
        return (
          <button
            key={project.dirName}
            onClick={() => openProject({ dirName: project.dirName })}
            data-testid={`sidebar-project-${project.dirName}`}
            title={collapsed ? project.displayName : undefined}
            className={active ? undefined : "shell-hoverable"}
            style={projectButtonStyle({ active, collapsed })}
          >
            <ColorDot color={project.color} />
            {!collapsed && (
              <span
                style={{
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  textAlign: "left",
                }}
              >
                {project.displayName}
              </span>
            )}
            {running &&
              (collapsed ? (
                <span style={{ position: "absolute", top: 4, right: 8 }}>
                  <PulseDot size={5} />
                </span>
              ) : (
                <PulseDot />
              ))}
          </button>
        );
      })}
    </>
  );
}

interface ProjectNavigationProps extends SidebarSectionProps {
  screen: Screen["name"];
  navigate: (name: "home" | "examples") => void;
  createProject: () => void;
}

export function ProjectNavigation({
  collapsed,
  screen,
  navigate,
  createProject,
}: ProjectNavigationProps) {
  return (
    <nav
      style={{
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div
        data-testid="sidebar-projects-section"
        style={projectsListStyle({ collapsed })}
      >
        <NavButton
          active={screen === "home"}
          collapsed={collapsed}
          onClick={() => navigate("home")}
          icon={<HomeIcon />}
          label="Home"
          testId="nav-home"
        />
        <NavButton
          active={screen === "examples"}
          collapsed={collapsed}
          onClick={() => navigate("examples")}
          icon={<GridIcon />}
          label="Example library"
          testId="nav-examples"
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: collapsed ? "center" : "space-between",
            padding: collapsed ? "16px 0 5px" : "18px 12px 7px",
          }}
        >
          {!collapsed && <span style={sectionLabelStyle}>Projects</span>}
          <button
            onClick={createProject}
            title="New project"
            data-testid="sidebar-new-project-plus"
            className="shell-hoverable shell-hoverable-text"
            style={{
              width: 22,
              height: 22,
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "var(--text-3)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <PlusIcon />
          </button>
        </div>

        <SidebarProjects collapsed={collapsed} />

        {!collapsed && (
          <button
            onClick={createProject}
            data-testid="sidebar-new-project"
            className="shell-dashed-hover"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 12px",
              borderRadius: "var(--radius)",
              border: "1px dashed var(--border-strong)",
              background: "transparent",
              color: "var(--text-3)",
              fontWeight: 600,
              fontSize: 13,
              fontFamily: "inherit",
              cursor: "pointer",
              marginTop: 6,
            }}
          >
            <PlusIcon />
            New project
          </button>
        )}
      </div>
    </nav>
  );
}

interface SupportLinksProps extends SidebarSectionProps {
  openAbout: () => void;
  startTour: () => void;
}

export function SupportLinks({
  collapsed,
  openAbout,
  startTour,
}: SupportLinksProps) {
  return (
    <div
      style={{
        padding: collapsed ? "0 10px 8px" : "0 12px 8px",
        display: "flex",
        flexDirection: "column",
        gap: 2,
      }}
    >
      <NavLink
        href={HELP_URL}
        collapsed={collapsed}
        onClick={() => track("Help.Open")}
        icon={<HelpIcon size={16} />}
        label="Help"
        testId="sidebar-help"
      />
      <NavButton
        active={false}
        collapsed={collapsed}
        onClick={() => {
          track("About.Open");
          openAbout();
        }}
        icon={<InfoIcon size={16} />}
        label="About"
        testId="sidebar-about"
      />
      <NavButton
        active={false}
        collapsed={collapsed}
        onClick={() => {
          track("Tour.Replay");
          startTour();
        }}
        icon={<CompassIcon size={16} />}
        label="Take the tour"
        testId="sidebar-tour"
      />
      {!collapsed && (
        <a
          href={AUTHOR_URL}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="sidebar-credit"
          className="shell-hoverable-text"
          style={{
            padding: "2px 12px 0",
            fontSize: 11.5,
            color: "var(--text-3)",
            textDecoration: "none",
          }}
        >
          Made by {AUTHOR_NAME}
        </a>
      )}
    </div>
  );
}
