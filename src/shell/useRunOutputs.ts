/**
 * The persisted record a run detail shows: for a finished run the log, the
 * final frame (as an object URL) and the output files from storage; for a
 * live run the output files, polled while the run writes them.
 */

import { useEffect, useState } from "react";
import { useStoreActions } from "../hooks";
import type { FileStat } from "../storage";

const OUTPUT_REFRESH_MS = 4000;

function isRunOutput(file: FileStat) {
  return file.type !== "directory" && !file.path.includes("/.atomify");
}

function createFrameUrl(frame: string | Uint8Array | null) {
  if (!(frame instanceof Uint8Array) || frame.length === 0) return null;
  const bytes = new Uint8Array(frame);
  return URL.createObjectURL(new Blob([bytes.buffer], { type: "image/png" }));
}

interface RunSource {
  live: boolean;
  dirName: string | undefined;
  runId: string;
}

// Poll live runs as the engine writes files.
function useLiveOutputList(
  { live, dirName, runId }: RunSource,
  setOutputs: (files: FileStat[]) => void,
) {
  const listFiles = useStoreActions((actions) => actions.projects.listFiles);
  useEffect(() => {
    if (!live || !dirName) return;
    const subdir = `runs/${runId}`;
    let mounted = true;
    const refresh = () => {
      listFiles({ subdir })
        .then((files) => {
          if (mounted) setOutputs(files.filter(isRunOutput));
        })
        .catch(() => {});
    };
    refresh();
    const interval = setInterval(refresh, OUTPUT_REFRESH_MS);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [live, dirName, runId, setOutputs, listFiles]);
}

export function useRunOutputs({ live, dirName, runId }: RunSource) {
  const readFile = useStoreActions((actions) => actions.projects.readFile);
  const readFileRaw = useStoreActions(
    (actions) => actions.projects.readFileRaw,
  );
  const listFiles = useStoreActions((actions) => actions.projects.listFiles);
  const [log, setLog] = useState<string[] | null>(null);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<FileStat[]>([]);

  // Finished runs: persisted log + frame + output list from storage.
  useEffect(() => {
    if (live || !dirName) {
      return;
    }
    let mounted = true;
    let objectUrl: string | null = null;
    async function loadRecord() {
      const [logText, frame, files] = await Promise.all([
        readFile(`runs/${runId}/log.lammps`).catch(() => ""),
        readFileRaw({ path: `runs/${runId}/.atomify/frame.png` }),
        listFiles({ subdir: `runs/${runId}` }),
      ]);
      if (!mounted) {
        return;
      }
      setLog(logText ? logText.split("\n") : []);
      objectUrl = createFrameUrl(frame);
      setFrameUrl(objectUrl);
      setOutputs(files.filter(isRunOutput));
    }
    void loadRecord().catch(() => {});
    return () => {
      mounted = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [live, dirName, runId, readFile, readFileRaw, listFiles]);

  useLiveOutputList({ live, dirName, runId }, setOutputs);
  return { log, frameUrl, outputs };
}
