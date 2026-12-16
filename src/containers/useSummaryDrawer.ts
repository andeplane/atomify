import { useEffect, useState } from "react";

const MOBILE_BREAKPOINT = 900;
const SIMULATION_SUMMARY_DRAWER_VISIBLE_KEY = "simulationSummaryDrawerVisible";

function drawerStorage() {
  return typeof window === "undefined" ? undefined : window.localStorage;
}

export function useSummaryDrawer() {
  const [isMobile, setIsMobile] = useState(
    window.innerWidth <= MOBILE_BREAKPOINT,
  );
  // State consistently represents the collapsed state.
  // Initial state is collapsed on mobile, expanded on desktop.
  const [isOverlayCollapsed, setIsOverlayCollapsed] = useState(isMobile);

  const [showAnalyze, setShowAnalyze] = useState(
    () =>
      drawerStorage()?.getItem(SIMULATION_SUMMARY_DRAWER_VISIBLE_KEY) ===
      "true",
  );

  // Track window width for responsive behavior
  useEffect(() => {
    const handleResize = () => {
      const newIsMobile = window.innerWidth <= MOBILE_BREAKPOINT;
      if (newIsMobile !== isMobile) {
        setIsMobile(newIsMobile);
        // Reset collapsed state when switching between mobile/desktop
        setIsOverlayCollapsed(newIsMobile);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [isMobile]);

  useEffect(() => {
    drawerStorage()?.setItem(
      SIMULATION_SUMMARY_DRAWER_VISIBLE_KEY,
      String(showAnalyze),
    );
  }, [showAnalyze]);

  return {
    isMobile,
    isOverlayCollapsed,
    setIsOverlayCollapsed,
    showAnalyze,
    setShowAnalyze,
  };
}
