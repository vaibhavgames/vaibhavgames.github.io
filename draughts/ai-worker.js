/* eslint-disable no-undef */
"use strict";

let scanModule = null;
let scanCmd = null;
let scanBootPromise = null;
let lastScanDone = null;

function ensureScan() {
  if (scanModule && scanCmd) return Promise.resolve(scanModule);
  if (scanBootPromise) return scanBootPromise;
  scanBootPromise = (async () => {
    postMessage({ type: "status", engine: "scan", state: "loading" });
    importScripts("engines/scan.js");
    scanModule = await createScan({
      locateFile: (file) => "engines/" + file,
      print: (line) => {
        if (typeof line === "string" && line.startsWith("done ")) {
          lastScanDone = line;
        }
      },
      printErr: () => {},
    });
    scanCmd = scanModule.cwrap("scan_command", null, ["string"]);
    scanCmd("hub");
    scanCmd("set-param name=variant value=normal");
    scanCmd("set-param name=eval value=pst");
    scanCmd("set-param name=tt-size value=20");
    scanCmd("init");
    postMessage({ type: "status", engine: "scan", state: "ready" });
    return scanModule;
  })().catch((err) => {
    scanBootPromise = null;
    scanModule = null;
    scanCmd = null;
    throw err;
  });
  return scanBootPromise;
}

onmessage = async (e) => {
  const m = e.data;
  if (!m) return;

  try {
    if (m.type === "search_scan") {
      await ensureScan();
      lastScanDone = null;
      scanCmd("pos pos=" + m.hubPos);
      if (m.depth > 0) {
        scanCmd("level depth=" + m.depth + " move-time=" + m.time);
      } else {
        scanCmd("level move-time=" + m.time);
      }
      scanCmd("go think");

      let hubMove = null;
      if (lastScanDone) {
        const match = lastScanDone.match(/\bmove=(\S+)/);
        if (match) hubMove = match[1];
      }
      postMessage({
        type: "result",
        id: m.id,
        hubMove,
      });
    }
  } catch (err) {
    postMessage({
      type: "error",
      id: m.id,
      message: String((err && err.stack) || err),
    });
  }
};
