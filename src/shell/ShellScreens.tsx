import type { Screen } from "../store/projects";
import Sidebar from "./Sidebar";
import HomeScreen from "./HomeScreen";
import ExamplesScreen from "./ExamplesScreen";
import ProjectWorkspace from "./ProjectWorkspace";
import NotebookTab from "./NotebookTab";

import Simulation from "../components/Simulation";
import TourController from "./tour/TourController";
import "./tokens.css";

const BASE_FONT_SIZE = 14;

function currentPage(screen: Screen) {
  switch (screen.name) {
    case "home":
      return <HomeScreen />;
    case "examples":
      return <ExamplesScreen />;
    case "project":
      return <ProjectWorkspace screen={screen} />;
  }
}

export function ShellScreens({
  screen,
  tourOn,
  endTour,
}: {
  screen: Screen;
  tourOn: boolean;
  endTour: () => void;
}) {
  return (
    <>
      <Simulation />
      <div
        className="atomify-shell"
        data-testid="shell-root"
        style={{
          height: "100vh",
          display: "flex",
          overflow: "hidden",
          background: "var(--bg)",
          color: "var(--text)",
          fontSize: BASE_FONT_SIZE,
        }}
      >
        <Sidebar />
        <main
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {currentPage(screen)}
          {/* Kept mounted across tabs/screens so JupyterLite never reloads. */}
          <NotebookTab />
        </main>
      </div>
      {tourOn && <TourController onEnd={endTour} />}
    </>
  );
}
