/* eslint-disable no-undef */
"use strict";

importScripts("engine.js");

onmessage = (e) => {
  const m = e.data;
  if (!m || m.type !== "choose_move") return;
  try {
    const game = ChessEngine.createGame(m.fen);
    if (m.positionCounts && typeof m.positionCounts === "object") {
      game.positionCounts = Object.assign(Object.create(null), m.positionCounts);
    }
    const move = ChessEngine.chooseAiMove(game, m.level);
    postMessage({
      type: "result",
      id: m.id,
      uci: move ? ChessEngine.moveToUci(move) : null,
    });
  } catch (err) {
    postMessage({
      type: "error",
      id: m.id,
      message: err && err.message ? err.message : String(err),
    });
  }
};
