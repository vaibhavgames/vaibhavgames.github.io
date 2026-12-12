"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

globalThis.ChessEngine = require("../chess/engine.js");
globalThis.DraughtsEngine = require("../draughts/engine.js");
globalThis.ArimaaEngine = require("../arimaa/engine.js");

const Replay = require("../replay.js");
const Storage = require("../storage.js");
const PWA = require("../pwa.js");
const Clock = require("../clock.js");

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

test("Storage tracks Draughts variant stats accurately for both AI and 2P modes", () => {
  Storage.clearAllData();
  Storage.recordCompletedGame("draughts", {
    variant: "english",
    mode: "ai",
    difficulty: "4",
    humanSide: "b",
    winnerSide: "b",
    outcomeForUser: "win",
    endReason: "no_moves",
    resultLabel: "You win",
    moveCount: 10,
    moves: ["11-15"],
  });
  Storage.recordCompletedGame("draughts", {
    variant: "english",
    mode: "pvp",
    winnerSide: "b",
    outcomeForUser: "p1_win",
    endReason: "no_moves",
    resultLabel: "Black wins",
    moveCount: 12,
    moves: ["11-15"],
  });
  Storage.recordCompletedGame("draughts", {
    variant: "english",
    mode: "pvp",
    winnerSide: null,
    outcomeForUser: "draw",
    endReason: "repetition",
    resultLabel: "Draw",
    moveCount: 20,
    moves: ["11-15"],
  });

  const eng = Storage.getStats("draughts").byVariant.english;
  assert.equal(eng.played, 3);
  assert.equal(eng.aiPlayed, 1);
  assert.equal(eng.wins, 1);
  assert.equal(eng.pvpPlayed, 2);
  assert.equal(eng.p1Wins, 1);
  assert.equal(eng.pvpDraws, 1);
  assert.equal(eng.draws, 0);
});

test("Service Worker and PWA helper share ENGINE_CACHE_NAME and ENGINE_URLS", () => {
  const swText = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  const cacheMatch = swText.match(/const ENGINE_CACHE_NAME = ['"]([^'"]+)['"]/);
  assert.ok(cacheMatch, "sw.js should define ENGINE_CACHE_NAME");
  assert.equal(cacheMatch[1], PWA.ENGINE_CACHE_NAME);

  const urlsBlock = swText.match(/const ENGINE_URLS = \[([\s\S]*?)\]/);
  assert.ok(urlsBlock, "sw.js should define ENGINE_URLS");
  const swUrls = [...urlsBlock[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(swUrls, PWA.ENGINE_URLS);

  assert.match(swText, /key !== CACHE_NAME && key !== ENGINE_CACHE_NAME/);
  assert.match(swText, /cache:\s*['"]reload['"]/);
  assert.match(swText, /cache:\s*['"]no-cache['"]/);
  assert.match(swText, /['"]clock\.js['"]/);
});

test("Storage syncs soundEnabled globally across all games and backups", () => {
  Storage.clearAllData();
  assert.equal(Storage.isSoundEnabled(), true);

  Storage.savePreferences("chess", { soundEnabled: false });
  assert.equal(Storage.isSoundEnabled(), false);
  for (const id of Storage.GAME_IDS) {
    assert.equal(Storage.getPreferences(id).soundEnabled, false);
  }

  const backup = Storage.exportAllData();
  Storage.setSoundEnabled(true);
  assert.equal(Storage.getPreferences("arimaa").soundEnabled, true);

  const imported = Storage.importAllData(backup);
  assert.equal(imported.ok, true);
  assert.equal(Storage.isSoundEnabled(), false);
  assert.equal(Storage.getPreferences("tic-tac-toe").soundEnabled, false);
});

test("Clock formats times, applies increments, pauses, and triggers timeout flag", () => {
  assert.equal(Clock.formatClockMs(180000), "03:00");
  assert.equal(Clock.formatClockMs(9450), "0:09.4");
  assert.equal(Clock.formatClockMs(0), "00:00");

  let fakeNow = 1000;
  let flaggedSide = null;
  const clock = Clock.createMatchClock({
    sides: ["w", "b"],
    presetId: "3+2",
    now: () => fakeNow,
    onFlag: (side) => {
      flaggedSide = side;
    },
  });

  assert.equal(clock.isEnabled(), true);
  assert.equal(clock.getRemaining("w"), 180000);

  // Move 1: White completes move 1; Black's clock starts running.
  clock.onMoveComplete("w", "b", true);
  fakeNow += 5000;
  assert.equal(clock.getRemaining("b"), 175000);

  // Pausing (e.g. during WASM loading) stops elapsed drain.
  clock.setPaused(true);
  fakeNow += 10000;
  assert.equal(clock.getRemaining("b"), 175000);
  clock.setPaused(false);

  // Black plays after another 2s -> gets +2s increment (175000 - 2000 + 2000 = 175000).
  fakeNow += 2000;
  clock.onMoveComplete("b", "w", true);
  assert.equal(clock.getRemaining("b"), 175000);

  // White burns full remaining clock -> flags.
  fakeNow += 181000;
  assert.equal(clock.flush(), false);
  assert.equal(flaggedSide, "w");
  assert.equal(clock.getRemaining("w"), 0);
  clock.destroy();

  const pgnTimeout = Replay.formatChessPgn({
    game: "chess",
    mode: "ai",
    difficulty: "4",
    humanSide: "w",
    winnerSide: "w",
    endReason: "timeout",
    moves: ["e4", "e5"],
  });
  assert.ok(pgnTimeout.includes('[Termination "time forfeit"]'));
  assert.ok(pgnTimeout.includes('[Result "1-0"]'));
});
