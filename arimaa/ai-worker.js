/* eslint-disable no-undef */
"use strict";

let sharpModule = null;
let sharpSetup = null;
let sharpSearch = null;
let bootPromise = null;

function ensureSharp() {
  if (sharpModule) return Promise.resolve(sharpModule);
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    postMessage({ type: "status", engine: "sharp", state: "loading" });
    importScripts("engines/sharp.js");
    sharpModule = await createArimaaSharp({
      locateFile: (file) => "engines/" + file,
      print: () => {},
      printErr: () => {},
    });
    sharpSetup = sharpModule.cwrap("arimaa_setup", "string", [
      "string",
      "number",
      "number",
      "number",
    ]);
    sharpSearch = sharpModule.cwrap("arimaa_search", "string", [
      "string",
      "number",
      "number",
      "number",
      "number",
      "number",
      "number",
    ]);
    postMessage({ type: "status", engine: "sharp", state: "ready" });
    return sharpModule;
  })().catch((err) => {
    bootPromise = null;
    sharpModule = null;
    sharpSetup = null;
    sharpSearch = null;
    throw err;
  });
  return bootPromise;
}

onmessage = async (e) => {
  const m = e.data;
  if (!m) return;

  try {
    await ensureSharp();
    if (m.type === "warmup") {
      postMessage({ type: "result", id: m.id, ready: true });
      return;
    }

    if (m.type === "setup") {
      const placements = sharpSetup(m.boardStr, m.pla, m.mode, m.seed);
      postMessage({ type: "result", id: m.id, placements });
      return;
    }

    if (m.type === "search") {
      const moveStr = sharpSearch(
        m.boardStr,
        m.pla,
        m.turnNumber,
        m.maxDepth,
        m.maxTime,
        m.randDelta,
        m.seed
      );
      postMessage({ type: "result", id: m.id, moveStr });
    }
  } catch (err) {
    postMessage({
      type: "error",
      id: m.id,
      message: String((err && err.stack) || err),
    });
  }
};
