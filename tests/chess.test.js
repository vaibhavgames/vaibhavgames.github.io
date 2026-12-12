"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const ChessEngine = require("../chess/engine.js");

function playSan(game, sanList) {
  for (const san of sanList) {
    const clean = san.replace(/[+#?!]+$/, "");
    const legal = ChessEngine.getLegalMoves(game);
    const match = legal.find((m) => {
      const tmp = ChessEngine.createGame(ChessEngine.gameToFen(game));
      const candidate = ChessEngine.getLegalMoves(tmp).find(
        (c) => c.from === m.from && c.to === m.to && c.promotion === m.promotion
      );
      const entry = ChessEngine.makeMove(tmp, candidate, true);
      return entry.san.replace(/[+#?!]+$/, "") === clean;
    });
    assert.ok(match, `Expected legal move for SAN "${san}"`);
    ChessEngine.makeMove(game, match, true);
  }
}

test("ChessEngine initial position has 20 legal moves and standard START_FEN", () => {
  const game = ChessEngine.createGame();
  assert.equal(ChessEngine.gameToFen(game), ChessEngine.START_FEN);
  assert.equal(ChessEngine.getLegalMoves(game).length, 20);
  assert.equal(game.status, "playing");
});

test("ChessEngine detects Fool's Mate checkmate", () => {
  const game = ChessEngine.createGame();
  playSan(game, ["f3", "e5", "g4", "Qh4"]);
  assert.equal(game.status, "checkmate");
  assert.equal(game.winner, "b");
  assert.equal(game.inCheck, true);
  assert.equal(ChessEngine.getLegalMoves(game).length, 0);
});

test("ChessEngine supports castling, en passant, promotion, uciToMove, and undo", () => {
  // Castling kingside and queenside
  const castleGame = ChessEngine.createGame("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  const wkCastle = ChessEngine.uciToMove(castleGame, "e1g1");
  assert.ok(wkCastle && wkCastle.isCastle === "K");
  ChessEngine.makeMove(castleGame, wkCastle, true);
  assert.equal(castleGame.board[ChessEngine.parseSquare("g1")].type, "K");
  assert.equal(castleGame.board[ChessEngine.parseSquare("f1")].type, "R");
  ChessEngine.undoMove(castleGame);
  assert.equal(
    ChessEngine.gameToFen(castleGame),
    "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"
  );

  // En passant capture
  const epGame = ChessEngine.createGame("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1");
  const epMove = ChessEngine.uciToMove(epGame, "e5d6");
  assert.ok(epMove && epMove.isEnPassant);
  ChessEngine.makeMove(epGame, epMove, true);
  assert.equal(epGame.board[ChessEngine.parseSquare("d5")], null);
  assert.equal(epGame.board[ChessEngine.parseSquare("d6")].color, "w");

  // Promotion via uciToMove
  const promoGame = ChessEngine.createGame("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
  const promoMove = ChessEngine.uciToMove(promoGame, "a7a8n");
  assert.ok(promoMove && promoMove.promotion === "N");
  ChessEngine.makeMove(promoGame, promoMove, true);
  assert.equal(promoGame.board[ChessEngine.parseSquare("a8")].type, "N");
});

test("ChessEngine detects stalemate", () => {
  const game = ChessEngine.createGame("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.equal(game.status, "stalemate");
  assert.equal(game.winner, null);
});

test("ChessEngine exports PIECE_NAMES, moveToUci, and gameToUciPosition", () => {
  assert.equal(ChessEngine.PIECE_NAMES.N, "Knight");
  assert.equal(ChessEngine.PIECE_NAMES.Q, "Queen");

  const game = ChessEngine.createGame();
  assert.equal(ChessEngine.gameToUciPosition(game), "position startpos");
  playSan(game, ["e4", "e5", "Nf3"]);
  assert.equal(
    ChessEngine.gameToUciPosition(game),
    "position startpos moves e2e4 e7e5 g1f3"
  );

  const customFen = "4k3/P7/8/8/8/8/8/4K3 w - - 0 1";
  const promoGame = ChessEngine.createGame(customFen);
  const promoMove = ChessEngine.uciToMove(promoGame, "a7a8n");
  assert.equal(ChessEngine.moveToUci(promoMove), "a7a8n");
  ChessEngine.makeMove(promoGame, promoMove, true);
  assert.equal(
    ChessEngine.gameToUciPosition(promoGame),
    `position fen ${customFen} moves a7a8n`
  );
});

test("ChessEngine timeoutGame marks winner and prevents moves after timeout", () => {
  const game = ChessEngine.createGame();
  assert.equal(ChessEngine.timeoutGame(game, "w"), true);
  assert.equal(game.status, "timeout");
  assert.equal(game.winner, "b");
  assert.equal(ChessEngine.timeoutGame(game, "b"), false);
});
