/* eslint-disable no-undef */
"use strict";

let marcherModule = null;
let marcherBootPromise = null;

let scanModule = null;
let scanCmd = null;
let scanBootPromise = null;
let lastScanDone = null;

function simdSupported() {
  try {
    return WebAssembly.validate(
      new Uint8Array([
        0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
        0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
        0x03, 0x02, 0x01, 0x00,
        0x0a, 0x09, 0x01, 0x07, 0x00, 0x41, 0x00, 0xfd, 0x0f, 0x1a, 0x0b,
      ])
    );
  } catch {
    return false;
  }
}

function ensureMarcher() {
  if (marcherModule) return Promise.resolve(marcherModule);
  if (marcherBootPromise) return marcherBootPromise;
  marcherBootPromise = (async () => {
    postMessage({ type: "status", engine: "marcher", state: "loading" });
    const useSimd = simdSupported();
    importScripts(useSimd ? "engines/marcher.js" : "engines/marcher-scalar.js");
    marcherModule = await createMarcher({
      locateFile: (file) => "engines/" + file,
    });
    postMessage({ type: "status", engine: "marcher", state: "ready" });
    return marcherModule;
  })();
  return marcherBootPromise;
}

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
  })();
  return scanBootPromise;
}

onmessage = async (e) => {
  const m = e.data;
  if (!m) return;

  try {
    if (m.type === "search_marcher") {
      const mod = await ensureMarcher();
      mod._wasm_search(
        BigInt(m.p1),
        BigInt(m.p2),
        BigInt(m.p1k),
        BigInt(m.p2k),
        m.player,
        m.time,
        m.depth,
        m.forced
      );
      const ptr = mod._wasm_result_ptr();
      const r = mod.HEAP32.subarray(ptr >> 2, (ptr >> 2) + 4);
      postMessage({
        type: "result",
        id: m.id,
        from: r[0],
        to: r[1],
        eval: r[2],
        depth: r[3],
      });
      return;
    }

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
