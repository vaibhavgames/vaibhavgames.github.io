"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

globalThis.ChessEngine = require("../chess/engine.js");
globalThis.DraughtsEngine = require("../draughts/engine.js");
globalThis.ArimaaEngine = require("../arimaa/engine.js");
globalThis.OthelloEngine = require("../othello/engine.js");
globalThis.ConnectFourEngine = require("../connect-four/engine.js");
globalThis.ShogiEngine = require("../shogi/engine.js");
globalThis.GoEngine = require("../go/engine.js");

const Replay = require("../replay.js");
const Glicko2 = require("../glicko2.js");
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
  const game = globalThis.DraughtsEngine.createGame("international");
  const legal = globalThis.DraughtsEngine.getLegalMoves(game);
  const firstMove = legal[0];
  const rec = globalThis.DraughtsEngine.makeMove(game, firstMove, true);

  const entry = {
    id: "dr-1",
    game: "draughts",
    variant: "international",
    mode: "ai",
    difficulty: "5",
    humanSide: "w",
    winnerSide: "w",
    endReason: "no_moves",
    moves: [rec.notation],
    endedAt: Date.UTC(2026, 11, 12),
  };

  const timeline = Replay.buildReplayTimeline(entry);
  assert.equal(timeline.ok, true);
  assert.equal(timeline.frames.length, 2);

  const pdn = Replay.formatDraughtsPdn(entry);
  assert.ok(pdn.includes('[GameType "20"]'));
  assert.ok(pdn.includes('[White "You"]'));
  assert.ok(pdn.includes('[Result "1-0"]'));
  assert.ok(pdn.includes(`1. ${rec.notation} 1-0`));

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
    variant: "international",
    mode: "ai",
    difficulty: "4",
    humanSide: "w",
    winnerSide: "w",
    outcomeForUser: "win",
    endReason: "no_moves",
    resultLabel: "You win",
    moveCount: 10,
    moves: ["32-28"],
  });
  Storage.recordCompletedGame("draughts", {
    variant: "international",
    mode: "pvp",
    winnerSide: "w",
    outcomeForUser: "p1_win",
    endReason: "no_moves",
    resultLabel: "White wins",
    moveCount: 12,
    moves: ["32-28"],
  });
  Storage.recordCompletedGame("draughts", {
    variant: "international",
    mode: "pvp",
    winnerSide: null,
    outcomeForUser: "draw",
    endReason: "repetition",
    resultLabel: "Draw",
    moveCount: 20,
    moves: ["32-28"],
  });

  const intl = Storage.getStats("draughts").byVariant.international;
  assert.equal(intl.played, 3);
  assert.equal(intl.aiPlayed, 1);
  assert.equal(intl.wins, 1);
  assert.equal(intl.pvpPlayed, 2);
  assert.equal(intl.p1Wins, 1);
  assert.equal(intl.pvpDraws, 1);
  assert.equal(intl.draws, 0);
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

test("Glicko-2 uses Lichess defaults and updates both human and engine ratings", () => {
  const player = Glicko2.createPlayerRating();
  assert.equal(player.rating, 1500);
  assert.equal(player.rd, 500);
  assert.equal(player.vol, 0.09);
  assert.equal(Glicko2.isProvisional(player), true);
  assert.equal(Glicko2.formatRating(player), "1500?");

  const engine = Glicko2.createEngineRating("chess", "4");
  assert.equal(engine.rating, 1550);

  // Win against slightly higher engine raises player significantly and lowers engine.
  const afterWin = Glicko2.updatePair(player, engine, 1, 1000);
  assert.ok(afterWin.player.rating > 1500);
  assert.ok(afterWin.engine.rating < 1550);
  assert.ok(afterWin.player.rd < 500);
  assert.ok(afterWin.engine.rd < engine.rd);
  assert.equal(afterWin.ratingChange.playerDelta, afterWin.ratingChange.playerAfter - 1500);
  assert.equal(afterWin.ratingChange.engineDelta, afterWin.ratingChange.engineAfter - 1550);

  // Loss lowers player and raises engine.
  const afterLoss = Glicko2.updatePair(player, engine, 0, 2000);
  assert.ok(afterLoss.player.rating < 1500);
  assert.ok(afterLoss.engine.rating > 1550);

  // Upset win against much stronger engine gains more than beating weaker engine.
  const weakEngine = Glicko2.createEngineRating("chess", "1");
  const strongEngine = Glicko2.createEngineRating("chess", "8");
  const winWeak = Glicko2.updatePair(player, weakEngine, 1, 3000);
  const winStrong = Glicko2.updatePair(player, strongEngine, 1, 3000);
  assert.ok(winStrong.player.rating > winWeak.player.rating);

  // Draw against stronger engine raises player; against weaker engine lowers player.
  const drawStrong = Glicko2.updatePair(player, strongEngine, 0.5, 4000);
  const drawWeak = Glicko2.updatePair(player, weakEngine, 0.5, 4000);
  assert.ok(drawStrong.player.rating > 1500);
  assert.ok(drawWeak.player.rating < 1500);

  // Repeated games lower RD below provisional threshold (110).
  let p = Glicko2.createPlayerRating();
  let e = Glicko2.createEngineRating("chess", "4");
  for (let i = 0; i < 20; i += 1) {
    const res = Glicko2.updatePair(p, e, i % 2 === 0 ? 1 : 0, 5000 + i);
    p = res.player;
    e = res.engine;
  }
  assert.ok(p.rd <= Glicko2.PROVISIONAL_RD);
  assert.ok(p.rd >= Glicko2.MIN_RD);
  assert.equal(Glicko2.isProvisional(p), false);

  // Rating floor holds at 400.
  let floored = Glicko2.createPlayerRating({ rating: 420, rd: 350 });
  for (let i = 0; i < 10; i += 1) {
    floored = Glicko2.updatePair(floored, weakEngine, 0, 6000 + i).player;
  }
  assert.ok(floored.rating >= Glicko2.MIN_RATING);
});

test("Storage persists Glicko-2 ratings on AI games, skips PvP, and restores backups", () => {
  Storage.clearAllData();
  const initialPlayer = Storage.getPlayerRating("chess");
  const initialEngine = Storage.getEngineRating("chess", "4");
  assert.equal(initialPlayer.rating, 1500);
  assert.equal(initialEngine.rating, 1550);

  // PvP game must not affect ratings.
  const pvpEntry = Storage.recordCompletedGame("chess", {
    mode: "pvp",
    winnerSide: "w",
    outcomeForUser: "p1_win",
    endReason: "checkmate",
    resultLabel: "Checkmate — White wins",
    moveCount: 4,
    moves: ["f3", "e5", "g4", "Qh4#"],
  });
  assert.equal(pvpEntry.ratingChange, null);
  assert.equal(Storage.getPlayerRating("chess").games, 0);

  // AI win updates both player and engine ratings and logs ratingHistory.
  const aiEntry = Storage.recordCompletedGame("chess", {
    mode: "ai",
    difficulty: "4",
    humanSide: "w",
    winnerSide: "w",
    outcomeForUser: "win",
    endReason: "checkmate",
    resultLabel: "Checkmate — You win",
    moveCount: 10,
    moves: ["e4", "e5"],
    endedAt: 10000,
  });
  assert.ok(aiEntry.ratingChange);
  assert.ok(aiEntry.ratingChange.playerDelta > 0);
  assert.ok(aiEntry.ratingChange.engineDelta < 0);

  const afterPlayer = Storage.getPlayerRating("chess");
  const afterEngine = Storage.getEngineRating("chess", "4");
  assert.equal(afterPlayer.games, 1);
  assert.equal(afterEngine.games, 1);
  assert.ok(afterPlayer.rating > 1500);
  assert.ok(afterEngine.rating < 1550);
  assert.equal(Storage.getRatingHistory("chess").length, 1);

  // Backup export/import preserves ratings.
  const backup = Storage.exportAllData();
  Storage.clearGameData("chess", { stats: true, history: true });
  assert.equal(Storage.getPlayerRating("chess").rating, 1500);
  assert.equal(Storage.getEngineRating("chess", "4").rating, 1550);

  const imported = Storage.importAllData(backup);
  assert.equal(imported.ok, true);
  assert.equal(Storage.getPlayerRating("chess").rating, afterPlayer.rating);
  assert.equal(Storage.getEngineRating("chess", "4").rating, afterEngine.rating);
});

test("Replay builds timelines and formats exports for Othello, Connect Four, Shogi, and Go", () => {
  const oth = Replay.buildReplayTimeline({
    game: "othello",
    mode: "ai",
    difficulty: "4",
    humanSide: "b",
    winnerSide: "b",
    endReason: "completed",
    moves: ["d3", "c3"],
  });
  assert.equal(oth.ok, true);
  assert.equal(oth.frames.length, 3);
  assert.ok(Replay.formatOthelloTranscript({ game: "othello", moves: ["d3", "c3"], winnerSide: "b" }).includes('[Result "1-0"]'));

  const c4 = Replay.buildReplayTimeline({
    game: "connect-four",
    mode: "pvp",
    winnerSide: "r",
    endReason: "connect4",
    moves: ["4", "3", "4", "3", "4", "3", "4"],
  });
  assert.equal(c4.ok, true);
  assert.equal(c4.frames.length, 8);
  assert.equal(c4.frames[7].winLine.length, 4);
  assert.ok(Replay.formatConnectFourNotation({ game: "connect-four", moves: ["4", "3"], winnerSide: "r" }).includes("1. 4 3"));

  const shogi = Replay.buildReplayTimeline({
    game: "shogi",
    mode: "ai",
    difficulty: "4",
    humanSide: "b",
    winnerSide: "b",
    endReason: "checkmate",
    moves: ["7g7f", "3c3d"],
  });
  assert.equal(shogi.ok, true);
  assert.equal(shogi.frames.length, 3);
  assert.ok(shogi.frames[2].sfen);
  assert.ok(Replay.formatShogiUsi({ game: "shogi", moves: ["7g7f", "3c3d"], winnerSide: "b" }).includes("1. 7g7f 3c3d"));

  const go = Replay.buildReplayTimeline({
    game: "go",
    variant: "9x9",
    mode: "ai",
    difficulty: "4",
    humanSide: "b",
    winnerSide: "b",
    endReason: "score",
    moves: ["E5", "C3", "pass", "pass"],
  });
  assert.equal(go.ok, true);
  assert.equal(go.frames.length, 5);
  const sgf = Replay.formatGoSgf({ game: "go", variant: "9x9", moves: ["E5", "C3", "pass"], winnerSide: "b" });
  assert.ok(sgf.includes("SZ[9]"));
  assert.ok(sgf.includes(";B[ee];W[cg];B[]"));
});

test("Regression: audit fixes for validation, XSS hardening, clock, glicko2, replay, chess, and connect-four", () => {
  // 1. Storage prototype safety, strict import validation, XSS field sanitization, soundEnabled preservation, AI-only draws
  Storage.clearAllData();
  assert.equal(Storage.getStats("constructor"), null);
  assert.equal(Storage.getScoreboard("constructor").X, 0);

  const badImport = Storage.importAllData(JSON.stringify({ data: { stats: "not-an-object" } }));
  assert.equal(badImport.ok, false);

  const sanitizedImport = Storage.importAllData(JSON.stringify({
    data: {
      preferences: { chess: { soundEnabled: false } },
      activeGames: { chess: ["bad-array"] },
      history: {
        chess: [{ id: "xss-1", game: "chess", moveCount: "<img src=x onerror=1>", ratingChange: { playerBefore: "<b>", playerAfter: 1500 } }],
      },
    },
  }));
  assert.equal(sanitizedImport.ok, true);
  assert.equal(Storage.getPreferences("chess").soundEnabled, false);
  assert.equal(Storage.getActiveGame("chess"), null);
  const importedEntry = Storage.getHistory("chess")[0];
  assert.equal(typeof importedEntry.moveCount, "number");
  assert.equal(importedEntry.ratingChange, null);

  Storage.clearAllData();
  Storage.recordCompletedGame("chess", { mode: "pvp", outcomeForUser: "draw", moveCount: 10 });
  const chessStats = Storage.getStats("chess");
  assert.equal(chessStats.draws, 0);
  assert.equal(chessStats.byMode.pvp.draws, 1);

  // 2. Glicko-2 score guard & vol clamping
  const pr = Glicko2.createPlayerRating({ vol: 1e200 });
  assert.equal(pr.vol, 0.2);
  const upd = Glicko2.updateOne({ rating: 1500, rd: 350, vol: 0.09 }, { rating: 1500, rd: 150 }, undefined);
  assert.equal(Number.isFinite(upd.rating), true);

  // 3. Clock sub-100ms formatting & read-only serialize()
  assert.equal(Clock.formatClockMs(50), "0:00.1");
  let now = 0;
  let flagged = false;
  const clk = Clock.createMatchClock({
    presetId: "5+0",
    now: () => now,
    onFlag: () => { flagged = true; },
  });
  clk.onMoveComplete("b", "w", true);
  now = 300001;
  const snap = clk.serialize();
  assert.equal(snap.remaining.w, 0);
  assert.equal(flagged, false);
  clk.destroy();

  // 4. Replay XSS parser rejection, Go resumed-scoring replay, formatGoSgf Draw
  const badTtt = Replay.buildReplayTimeline({ game: "tic-tac-toe", moves: ["X → R1,C1 <img src=x>"] });
  assert.equal(badTtt.ok, false);
  const badDraughts = Replay.buildReplayTimeline({ game: "draughts", moves: ["32-28 <img src=x>"] });
  assert.equal(badDraughts.ok, false);
  const resumedGo = Replay.buildReplayTimeline({
    game: "go",
    variant: "9x9",
    moves: ["D4", "pass", "pass", "E5", "pass", "pass"],
    endReason: "score",
  });
  assert.equal(resumedGo.ok, true);
  assert.equal(resumedGo.frames.length, 7);
  assert.ok(Replay.formatGoSgf({ game: "go", variant: "9x9", moves: ["E5", "pass"], endReason: "score" }).includes("RE[Draw]"));

  // 5. Chess getLegalMoves returns [] after timeout
  const ChessEngine = require("../chess/engine.js");
  const cg = ChessEngine.createGame();
  assert.equal(ChessEngine.timeoutGame(cg, "w"), true);
  assert.deepEqual(ChessEngine.getLegalMoves(cg), []);

  // 6. Connect Four restoreGame recomputes heights & Level 8 completes within budget
  const C4 = require("../connect-four/engine.js");
  const g4 = C4.createGame();
  C4.makeMove(g4, 3);
  const restored = C4.restoreGame({ board: g4.board.slice(), turn: g4.turn, history: g4.history.slice() });
  assert.equal(restored.heights[3], 1);
  const t0 = Date.now();
  const c4Move = C4.chooseAiMove(g4, "8");
  const elapsed = Date.now() - t0;
  assert.ok(Number.isInteger(c4Move) && c4Move >= 0 && c4Move < C4.COLS);
  assert.ok(elapsed < 1500, `Connect Four Lvl 8 should stay responsive (took ${elapsed}ms)`);
});

test("Regression: Shogi pieceSet default, Connect Four timeout tag, and Arimaa pull-trap step cost", () => {
  Storage.clearAllData();
  assert.equal(Storage.getPreferences("shogi").pieceSet, "english");

  const c4Timeout = Replay.formatConnectFourNotation({
    game: "connect-four",
    mode: "ai",
    difficulty: "4",
    humanSide: "r",
    winnerSide: "r",
    endReason: "timeout",
    moves: ["4", "3"],
  });
  assert.ok(c4Timeout.includes('[Termination "time forfeit"]'));
  assert.ok(c4Timeout.includes('[Result "1-0"]'));

  const Arimaa = require("../arimaa/engine.js");
  const ag = Arimaa.createGame(false);
  ag.phase = "playing";
  ag.turn = "g";
  ag.stepsLeft = 4;
  // Gold Elephant on c2 pulls Silver Rabbit from b2 while stepping onto unsupported trap c3.
  const c2 = Arimaa.parseSquare("c2");
  const c3 = Arimaa.parseSquare("c3");
  const b2 = Arimaa.parseSquare("b2");
  ag.board.fill(null);
  ag.board[c2] = { color: "g", type: "E" };
  ag.board[b2] = { color: "s", type: "R" };
  ag.board[Arimaa.parseSquare("a1")] = { color: "g", type: "R" };
  ag.board[Arimaa.parseSquare("h8")] = { color: "s", type: "E" };
  ag.turnStartBoardKey = Arimaa.boardKey(ag.board);

  const rec = Arimaa.applyAction(ag, { kind: "pull", from: c2, to: c3, enemySq: b2 });
  assert.ok(rec);
  assert.equal(ag.board[c3], null, "Puller should be captured on unsupported trap c3");
  assert.deepEqual(ag.board[b2], { color: "s", type: "R" }, "Enemy should not be pulled after puller dies");
  assert.equal(ag.stepsLeft, 3, "Pull where puller dies on step 1 should deduct only 1 step");
});

test("Architectural upgrades: Shogi sennichite, Go superko, undoStack persistence, and AI time budgets", () => {
  // 1. Shogi sennichite (4-fold repetition draw) + undoStack round-trip + Lvl 8 time budget
  const Shogi = require("../shogi/engine.js");
  const sg = Shogi.createGame();
  const moveSequence = ["7i6h", "3a4b", "6h7i", "4b3a"];
  for (let rep = 0; rep < 3; rep += 1) {
    for (const usi of moveSequence) {
      assert.ok(!sg.isOver, `Should not be over before 4th repetition (rep=${rep}, usi=${usi})`);
      const m = Shogi.parseUsiMove(sg, usi);
      assert.ok(m, `Expected legal move ${usi}`);
      Shogi.makeMove(sg, m, true);
    }
  }
  assert.equal(sg.isOver, true, "4th occurrence should end in sennichite draw");
  assert.equal(sg.winner, null);
  assert.equal(sg.endReason, "repetition");

  const shogiSaved = Shogi.serializeGame(sg);
  const shogiRestored = Shogi.restoreGame(shogiSaved);
  assert.ok(shogiRestored.undoStack.length > 0, "Shogi undoStack should persist across reload");
  assert.equal(Shogi.undoMove(shogiRestored), true);
  assert.equal(shogiRestored.isOver, false, "Undoing 4th repetition should reopen the game");

  const sgFresh = Shogi.createGame();
  const tS = Date.now();
  const shogiMove = Shogi.chooseAiMove(sgFresh, "8");
  assert.ok(shogiMove);
  assert.ok(Date.now() - tS < 2000, `Shogi Lvl 8 should respect time budget (took ${Date.now() - tS}ms)`);

  // 2. Go positional superko + undoStack round-trip + 13x13 Lvl 8 time budget
  const Go = require("../go/engine.js");
  const gg = Go.createGame(9);
  const a1 = Go.coordsToSq(0, 0, 9);
  const b1 = Go.coordsToSq(0, 1, 9);
  const c1 = Go.coordsToSq(0, 2, 9);
  Go.makeMove(gg, a1, true); // B plays a1
  const keyAfterA1 = gg.positionKeys[gg.positionKeys.length - 1];
  assert.ok(keyAfterA1);
  // Undo round-trip after serialize/restore
  const goRestored = Go.restoreGame(Go.serializeGame(gg));
  assert.equal(goRestored.undoStack.length, 1, "Go undoStack should persist across reload");
  assert.equal(Go.undoMove(goRestored), true);
  assert.equal(goRestored.board[a1], null);
  // Simulate a prior board key in positionKeys that isn't prevBoardKey (multi-move cycle)
  gg.positionKeys.push(gg.board.map((v, i) => (i === b1 ? "w" : v || ".")).join(""));
  assert.equal(Go.isLegalMove(gg, b1, "w"), false, "Positional superko should reject recreating any earlier position");
  assert.equal(Go.isLegalMove(gg, c1, "w"), true, "Unseen position should remain legal");

  const gg13 = Go.createGame(13);
  const tG = Date.now();
  const go13Move = Go.chooseAiMove(gg13, "8");
  assert.ok(Number.isInteger(go13Move));
  assert.ok(Date.now() - tG < 2000, `Go 13x13 Lvl 8 should respect time budget (took ${Date.now() - tG}ms)`);

  // 3. Othello undoStack round-trip + Lvl 8 time budget
  const Othello = require("../othello/engine.js");
  const og = Othello.createGame();
  const oMove = Othello.getLegalMoves(og)[0];
  Othello.makeMove(og, oMove, true);
  const oRestored = Othello.restoreGame(Othello.serializeGame(og));
  assert.equal(oRestored.undoStack.length, 1, "Othello undoStack should persist across reload");
  assert.equal(Othello.undoMove(oRestored), true);
  assert.equal(oRestored.history.length, 0);

  const tO = Date.now();
  const othMove = Othello.chooseAiMove(Othello.createGame(), "8");
  assert.ok(othMove);
  assert.ok(Date.now() - tO < 2000, `Othello Lvl 8 should respect time budget (took ${Date.now() - tO}ms)`);

  // 4. Connect Four undoStack round-trip
  const C4 = require("../connect-four/engine.js");
  const c4g = C4.createGame();
  C4.makeMove(c4g, 3, true);
  const c4Restored = C4.restoreGame(C4.serializeGame(c4g));
  assert.equal(c4Restored.undoStack.length, 1, "Connect Four undoStack should persist across reload");
  assert.equal(C4.undoMove(c4Restored), true);
  assert.equal(c4Restored.heights[3], 0);
});

