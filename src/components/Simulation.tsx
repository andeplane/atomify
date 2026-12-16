import { useCallback, useEffect, useRef } from "react";
import { useEngine, useEngineState, useStoreActions } from "../hooks";
// The atomify wasm build is a multithreaded KOKKOS/pthreads module that must
// run inside a Web Worker (it cannot initialize on the main thread). It is
// owned by LammpsWorkerProxy, which spawns the worker (lammps.worker.ts) and
// keeps the latest streamed frame; the run pipeline (RunController) feeds
// each run's frames into the modifier/render pipeline. The proxy is
// registered in the EngineRegistry, not the store.
// See src/wasm/LammpsWorkerProxy.ts.
import { LammpsWorkerProxy } from "../wasm/LammpsWorkerProxy";
import { useViewportShortcuts } from "./useViewportShortcuts";
import { useShellUI } from "../shell/ShellContext";
import { time_event, track } from "../utils/metrics";

const DOWNLOAD_PROGRESS = { started: 0.3, loaded: 0.6 };

function SimulationComponent() {
  const engine = useEngine();
  const lammps = useEngineState((objects) => objects.lammps);
  const addLammpsOutput = useStoreActions(
    (actions) => actions.simulation.addLammpsOutput,
  );
  // Hook-based toasts: antd's static notification functions don't render
  // under React 19 (see ShellContext.tsx). Mounted inside ShellUIContext.
  const { notify } = useShellUI();
  const setEngineError = useStoreActions(
    (actions) => actions.app.setEngineError,
  );
  const setStatus = useStoreActions((actions) => actions.app.setStatus);
  const loadStartedRef = useRef(false);

  const onPrint = useCallback(
    (text: string) => {
      if (
        text.includes("Atomify::canceled") ||
        text.includes("JS async step callback rejected")
      ) {
        // Stop-button aborts, not real errors
        return;
      }
      addLammpsOutput(text);
      console.log(text);
    },
    [addLammpsOutput],
  );

  useViewportShortcuts(lammps, notify);

  useEffect(() => {
    // The registered engine outlives this component, so a remount doesn't
    // spawn a second one; the ref covers the window before the load finishes.
    if (lammps || loadStartedRef.current) {
      return;
    }
    loadStartedRef.current = true;
    setEngineError(undefined);
    setStatus({
      title: "Downloading LAMMPS ...",
      text: "",
      progress: DOWNLOAD_PROGRESS.started,
    });
    time_event("WASM.Load");
    // The atomify wasm build is a multithreaded KOKKOS/pthreads + ASYNCIFY
    // module. A pthreads module cannot initialize on the browser main thread
    // (its thread-pool handshake blocks on Atomics.wait, forbidden off a
    // Worker), so it runs inside a Web Worker. Where the page is not
    // cross-origin isolated (Safari has no COEP credentialless, so it never
    // is), SharedArrayBuffer is missing and the proxy picks the serial
    // (non-KOKKOS) build instead; see wasm/engineVariant.ts. The proxy owns that worker and
    // is the app's LammpsWeb: the modifier/render pipeline reads the typed
    // arrays of its latest streamed frame, and engine-FS writes are forwarded
    // to the worker as commands. The run pipeline (RunController) owns the
    // proxy's step listener while a run streams.
    Promise.resolve()
      .then(async () => {
        const proxy = new LammpsWorkerProxy();
        proxy.onPrint(onPrint);
        proxy.onError((message) => onPrint(message));
        // A crashed worker can't be restarted in place: flag the engine as
        // unavailable (sidebar chip, run buttons disabled) until a reload.
        // Any in-flight run has already been failed by the proxy.
        proxy.onCrash((message) => {
          setEngineError(`${message}. Reload the page to restart the engine.`);
          notify.error({
            message: "The simulation engine crashed",
            description: "Reload the page to restart the engine.",
          });
        });
        await proxy.load();
        return proxy;
      })
      .then((proxy) => {
        track("WASM.Load");
        setStatus({
          title: "Downloading LAMMPS ...",
          text: "",
          progress: DOWNLOAD_PROGRESS.loaded,
        });
        engine.setLammps(proxy);
        setStatus(undefined);
      })
      .catch((error: unknown) => {
        // The module failed to load — don't leave the UI stuck on the
        // "Downloading LAMMPS …" spinner with no explanation.
        const message = error instanceof Error ? error.message : String(error);
        setEngineError(message);
        onPrint(`Failed to load LAMMPS: ${message}`);
        setStatus(undefined);
        notify.error({
          message: "Failed to load LAMMPS",
          description: message,
        });
      });
  }, [engine, lammps, onPrint, setStatus, setEngineError, notify]);
  return <></>;
}
export default SimulationComponent;
