/**
 * The Atomify shell (ADR-003): sidebar + typed-screen main area, theme
 * wiring, deep links, autosave flushing on visibility changes, notice
 * toasts, and the run launcher. This IS the app — the legacy embedded-mode
 * shell was removed 2026-07-11.
 */

import { useEffect } from "react";
import { ConfigProvider, notification } from "antd";
import { useStoreState } from "../hooks";
import { useSimulationNotifications } from "../hooks/useSimulationNotifications";
import { shellThemeConfig } from "../theme";
import { ShellUIContext } from "./ShellContext";
import { useShellServices } from "./useShellServices";
import { useRunNotices } from "./useRunNotices";
import { useShellNavigation } from "./useShellNavigation";
import { ShellScreens } from "./ShellScreens";

function Shell() {
  // Hook-based notifications: antd v5's static notification API does not
  // render under React 19, so every shell toast goes through this instance.
  const [notify, notificationHolder] = notification.useNotification();
  useSimulationNotifications(notify);
  const theme = useStoreState((state) => state.settings.theme);
  // --- Theme -> document root -------------------------------------------------
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const { screen, startTour, tourOn, setTourOn } = useShellNavigation();
  useRunNotices(notify);

  const { ui, dialogs } = useShellServices({ notify, startTour });
  return (
    <ConfigProvider theme={shellThemeConfig(theme)}>
      <ShellUIContext.Provider value={ui}>
        {notificationHolder}
        <ShellScreens
          screen={screen}
          tourOn={tourOn}
          endTour={() => setTourOn(false)}
        />
        {dialogs}
      </ShellUIContext.Provider>
    </ConfigProvider>
  );
}

export default Shell;
