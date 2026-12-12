"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

globalThis.ChessEngine = require("../chess/engine.js");
globalThis.DraughtsEngine = require("../draughts/engine.js");
globalThis.ArimaaEngine = require("../arimaa/engine.js");

const Replay = require("../replay.js");
const Storage = require("../storage.js");

test("Replay builds Chess timeline with per-frame FEN and formats PGN", () => {
  const entry = {
    id: "chess-1",
    game: "chess",
    mode: "ai",
    difficulty: "4",
    humanSide: "w",
    winnerSide: "b",
    endReason: "checkmate",
    moves: ["f3", "e5", "g4", "Qh4#"],
    endedAt: Date.UTC(2026, 11, 12),
  };

  const timeline = Replay.buildReplayTimeline(entry);
  assert.equal(timeline.ok, true);
  assert.equal(timeline.frames.length, 5);
  assert.equal(timeline.frames[0].fen, globalThis.ChessEngine.START_FEN);
  assert.ok(timeline.frames[4].fen.includes(" w "));
  assert.equal(timeline.frames[4].inCheck, true);

  const pgn = Replay.formatChessPgn(entry);
  assert.ok(pgn.includes('[White "You"]'));
  assert.ok(pgn.includes('[Black "Stockfish 19 (Lvl 4)"]'));
  assert.ok(pgn.includes('[Result "0-1"]'));
  assert.ok(pgn.includes("1. f3 e5 2. g4 Qh4# 0-1"));
});

test("Replay builds Draughts timeline and formats PDN", () => {
  const game = globalThis.DraughtsEngine.createGame("english");
  const legal = globalThis.DraughtsEngine.getLegalMoves(game);
  const firstMove = legal[0];
  const rec = globalThis.DraughtsEngine.makeMove(game, firstMove, true);

  const entry = {
    id: "dr-1",
    game: "draughts",
    variant: "english",
    mode: "ai",
    difficulty: "5",
    humanSide: "b",
    winnerSide: "b",
    endReason: "no_moves",
    moves: [rec.notation],
    endedAt: Date.UTC(2026, 11, 12),
  };

  const timeline = Replay.buildReplayTimeline(entry);
  assert.equal(timeline.ok, true);
  assert.equal(timeline.frames.length, 2);

  const pdn = Replay.formatDraughtsPdn(entry);
  assert.ok(pdn.includes('[GameType "21"]'));
  assert.ok(pdn.includes('[Black "You"]'));
  assert.ok(pdn.includes('[Result "1-0"]'));
  assert.ok(pdn.includes(`1. ${rec.notation} 1-0`));

  const englishPvpPdn = Replay.formatDraughtsPdn({
    game: "draughts",
    variant: "english",
    mode: "pvp",
    winnerSide: "b",
    endReason: "no_moves",
    moves: [rec.notation],
    endedAt: Date.UTC(2026, 11, 12),
  });
  assert.ok(englishPvpPdn.includes('[Black "Player 1"]'));
  assert.ok(englishPvpPdn.includes('[White "Player 2"]'));
  assert.ok(englishPvpPdn.includes('[Result "1-0"]'));

  const intlPvpPdn = Replay.formatDraughtsPdn({
    game: "draughts",
    variant: "international",
    mode: "pvp",
    winnerSide: "w",
    endReason: "no_moves",
    moves: ["32-28"],
    endedAt: Date.UTC(2026, 11, 12),
  });
  assert.ok(intlPvpPdn.includes('[White "Player 1"]'));
  assert.ok(intlPvpPdn.includes('[Black "Player 2"]'));
  assert.ok(intlPvpPdn.includes('[Result "1-0"]'));
});

test("Replay builds Tic-Tac-Toe and Arimaa timelines and formats Arimaa log", () => {
  const tttTimeline = Replay.buildReplayTimeline({
    game: "tic-tac-toe",
    moves: ["X → R2,C2", "O → R1,C1", "X → R1,C3"],
  });
  assert.equal(tttTimeline.ok, true);
  assert.equal(tttTimeline.frames.length, 4);
  assert.equal(tttTimeline.frames[1].board[4], "X");

  // Build valid Arimaa 1-turn sequence ending in finalBoard
  const ag = globalThis.ArimaaEngine.createGame(true);
  const initialBoard = ag.board.map((p) => (p ? (p.color === "g" ? p.type : p.type.toLowerCase()) : null));
  const goldRabbitSq = globalThis.ArimaaEngine.parseSquare("a2");
  const destSq = globalThis.ArimaaEngine.parseSquare("a3");
  ag.board[destSq] = null;
  globalThis.ArimaaEngine.applyAction(ag, { kind: "step", from: goldRabbitSq, to: destSq });
  const turnRec = globalThis.ArimaaEngine.endTurn(ag, true);
  const finalBoard = ag.board.map((p) => (p ? (p.color === "g" ? p.type : p.type.toLowerCase()) : null));

  const arimaaEntry = {
    game: "arimaa",
    mode: "ai",
    difficulty: "6",
    humanSide: "g",
    winnerSide: "g",
    endReason: "goal",
    moves: [`1g: ${turnRec.notation}`],
    initialBoard,
    finalBoard,
    endedAt: Date.UTC(2026, 11, 12),
  };

  const arimaaTimeline = Replay.buildReplayTimeline(arimaaEntry);
  assert.equal(arimaaTimeline.ok, true);
  assert.equal(arimaaTimeline.frames.length, 2);

  const arimaaLog = Replay.formatArimaaNotation(arimaaEntry);
  assert.ok(arimaaLog.includes('[Event "Vaibhav Games Arimaa"]'));
  assert.ok(arimaaLog.includes('[Gold "You"]'));
  assert.ok(arimaaLog.includes('[Silver "bot_sharp (Lvl 6)"]'));
  assert.ok(arimaaLog.includes('[Result "1-0"]'));
  assert.ok(arimaaLog.includes('[GoldSetup "'));
  assert.ok(arimaaLog.includes('[SilverSetup "'));
  assert.ok(arimaaLog.includes(`1g: ${turnRec.notation}`));
});

test("Storage tracks stats, history, and JSON backup import/export", () => {
  Storage.clearAllData();
  Storage.recordCompletedGame("chess", {
    mode: "ai",
    difficulty: "4",
    humanSide: "w",
    winnerSide: "w",
    outcomeForUser: "win",
    endReason: "checkmate",
    resultLabel: "Checkmate — You win (White)",
    moveCount: 12,
    moves: ["e4", "e5"],
    startedAt: 1000,
    endedAt: 5000,
  });

  const stats = Storage.getStats("chess");
  assert.equal(stats.gamesPlayed, 1);
  assert.equal(stats.wins, 1);
  assert.equal(stats.currentStreak, 1);

  const backupJson = Storage.exportAllData();
  Storage.clearAllData();
  assert.equal(Storage.getStats("chess").gamesPlayed, 0);

  const imported = Storage.importAllData(backupJson);
  assert.equal(imported.ok, true);
  assert.equal(imported.totalGames, 1);
  assert.equal(Storage.getStats("chess").wins, 1);
});
