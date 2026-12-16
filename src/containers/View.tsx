import { useState, type CSSProperties } from "react";
import { Layout, Row, Col, Progress, Modal, Button } from "antd";
import { useStoreState } from "../hooks";
import { track } from "../utils/metrics";
import ResponsiveSimulationSummary from "../components/ResponsiveSimulationSummary";
import SelectedAtomsInfo from "../components/SelectedAtomsInfo";
import ColorModifierSettings from "../modifiers/ColorModifierSettings";
import { ViewAnnotations } from "./ViewAnnotations";

import { useSummaryDrawer } from "./useSummaryDrawer";
import { useViewport } from "./useViewport";

const { Header } = Layout;

interface ViewProps {
  visible: boolean;
  /**
   * Pane mode (new shell's run detail): fill the parent container instead of
   * the viewport, hide the legacy header/summary overlays (the run detail has
   * its own status panel), suppress the no-simulation modal, and release the
   * registered visualizer on unmount so a remount can recreate it.
   */
  pane?: boolean;
}

const HEADER_STYLE: CSSProperties = {
  backgroundColor: "rgba(0,0,0,0)",
  position: "fixed",
  zIndex: 100,
};
const TITLE_STYLE: CSSProperties = { fontSize: "32px", fontWeight: 600 };
const PAN_INDICATOR_STYLE: CSSProperties = {
  position: "absolute",
  bottom: 12,
  left: 12,
  zIndex: 1,
  padding: "4px 10px",
  borderRadius: 999,
  background: "rgba(0, 0, 0, 0.55)",
  color: "rgba(255, 255, 255, 0.85)",
  fontSize: 12,
  pointerEvents: "none",
};
const FULL_PERCENT = 100;
const PROGRESS_BAR_HEIGHT = 8;

function ViewHeader({ title }: { title: string }) {
  const running = useStoreState((state) => state.simulation.running);
  const runTotalTimesteps = useStoreState(
    (state) => state.simulationStatus.runTotalTimesteps,
  );
  const runTimesteps = useStoreState(
    (state) => state.simulationStatus.runTimesteps,
  );

  return (
    <Header className="site-layout-background" style={HEADER_STYLE}>
      <Col>
        <Row style={TITLE_STYLE}>{title}</Row>
        <Row>
          {running && (
            <Progress
              showInfo={false}
              style={{ marginTop: "-15px" }}
              strokeColor={{ "0%": "#108ee9", "100%": "#87d068" }}
              size={["100%", PROGRESS_BAR_HEIGHT]}
              percent={Math.round(
                FULL_PERCENT * (runTimesteps / (runTotalTimesteps + 1)),
              )}
            />
          )}
        </Row>
      </Col>
    </Header>
  );
}

function View({ visible, pane = false }: ViewProps) {
  const [hideNoSimulation, setHideNoSimulation] = useState(false);
  const [showColorSettings, setShowColorSettings] = useState(false);
  const timesteps = useStoreState((state) => state.simulationStatus.timesteps);

  const {
    isMobile,
    isOverlayCollapsed,
    setIsOverlayCollapsed,
    showAnalyze,
    setShowAnalyze,
  } = useSummaryDrawer();
  const {
    domElement,
    visualizer,
    particles,
    renderSettings,
    colorModifier,
    loadedWorkdir,
    panMode,
    selectedAtoms,
    handleClearSelection,
  } = useViewport({ visible, pane });
  const height = pane ? "100%" : "100vh";
  const title = loadedWorkdir ?? "No simulation";
  const showNoSimulationModal =
    loadedWorkdir == null && !hideNoSimulation && !pane;

  return (
    <Layout style={{ height }}>
      {!pane && <ViewHeader title={title} />}
      <div id="canvas-container" style={{ height: "100%", width: "100%" }}>
        <div
          ref={domElement}
          style={{ height, width: "100%", position: "relative" }}
        >
          {showColorSettings && (
            <ColorModifierSettings
              open={true}
              onClose={() => setShowColorSettings(false)}
            />
          )}
          {!pane && (
            <ResponsiveSimulationSummary
              isMobile={isMobile}
              isOverlayCollapsed={isOverlayCollapsed}
              showAnalyze={showAnalyze}
              onExpand={() => setIsOverlayCollapsed(false)}
              onCollapse={() => setIsOverlayCollapsed(true)}
              onShowMore={() => {
                track("SimulationSummary.ShowMore");
                // Only allow expanded view on desktop
                if (!isMobile) {
                  setShowAnalyze(true);
                }
              }}
              onShowLess={() => {
                track("SimulationSummary.ShowLess");
                setShowAnalyze(false);
              }}
            />
          )}
          {panMode && (
            <div data-testid="pan-mode-indicator" style={PAN_INDICATOR_STYLE}>
              Pan mode · press P to rotate
            </div>
          )}
          <SelectedAtomsInfo
            selectedAtoms={selectedAtoms}
            particles={particles}
            timesteps={timesteps}
            onClearSelection={handleClearSelection}
          />
          <ViewAnnotations
            visualizer={visualizer}
            domElement={domElement}
            renderSettings={renderSettings}
            colorModifier={colorModifier}
            openSettings={() => setShowColorSettings(true)}
          />
        </div>
      </div>
      {showNoSimulationModal && (
        <Modal
          open
          onCancel={() => setHideNoSimulation(true)}
          footer={[
            <Button key="ok" onClick={() => setHideNoSimulation(true)}>
              OK
            </Button>,
          ]}
          title="No simulation"
        >
          You can create a new simulation or run one of the built-in examples.
        </Modal>
      )}
    </Layout>
  );
}

export default View;
