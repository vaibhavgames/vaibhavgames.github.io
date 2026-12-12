"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const DraughtsEngine = require("../draughts/engine.js");

test("DraughtsEngine International 10x10 initializes 20 pieces per side and 9 opening moves", () => {
  const game = DraughtsEngine.createGame("international");
  assert.equal(game.turn, "w");
  assert.equal(game.board.filter((p) => p && p.color === "w").length, 20);
  assert.equal(game.board.filter((p) => p && p.color === "b").length, 20);
  assert.equal(DraughtsEngine.getLegalMoves(game).length, 9);
});

test("DraughtsEngine International 10x10 enforces mandatory capture and undo restores state", () => {
  const game = DraughtsEngine.createGame("international");
  game.board.fill(null);
  // White man at (6,5) can jump Black man at (5,4) onto (4,3)
  const wSq = DraughtsEngine.coordsToSquare(6, 5, 10);
  const bSq = DraughtsEngine.coordsToSquare(5, 4, 10);
  const quietSq = DraughtsEngine.coordsToSquare(7, 0, 10);
  game.board[wSq] = { color: "w", king: false };
  game.board[bSq] = { color: "b", king: false };
  game.board[quietSq] = { color: "w", king: false };
  game.turn = "w";

  assert.equal(DraughtsEngine.hasMandatoryCapture(game), true);
  const moves = DraughtsEngine.getLegalMoves(game);
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0].captures, [bSq]);

  DraughtsEngine.makeMove(game, moves[0], true);
  assert.equal(game.board[bSq], null);
  assert.equal(game.captured.w.length, 1);

  DraughtsEngine.undoMove(game, true);
  assert.equal(game.turn, "w");
  assert.ok(game.board[bSq] && game.board[bSq].color === "b");
  assert.equal(game.captured.w.length, 0);
});

test("DraughtsEngine International 10x10 enforces majority capture and flying kings", () => {
  const game = DraughtsEngine.createGame("international");
  assert.equal(game.turn, "w");
  assert.equal(game.board.filter((p) => p && p.color === "w").length, 20);
  assert.equal(game.board.filter((p) => p && p.color === "b").length, 20);

  // Setup majority capture: White man at (6,3) can take 2 Black pieces or another White man at (6,7) can take 1
  game.board.fill(null);
  game.board[DraughtsEngine.coordsToSquare(6, 3, 10)] = { color: "w", king: false };
  game.board[DraughtsEngine.coordsToSquare(5, 4, 10)] = { color: "b", king: false };
  game.board[DraughtsEngine.coordsToSquare(3, 4, 10)] = { color: "b", king: false };
  game.board[DraughtsEngine.coordsToSquare(6, 7, 10)] = { color: "w", king: false };
  game.board[DraughtsEngine.coordsToSquare(5, 8, 10)] = { color: "b", king: false };
  game.turn = "w";

  const moves = DraughtsEngine.getLegalMoves(game);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].captures.length, 2);

  // Flying king long-range slide
  const kingGame = DraughtsEngine.createGame("international");
  kingGame.board.fill(null);
  kingGame.board[DraughtsEngine.coordsToSquare(9, 0, 10)] = { color: "w", king: true };
  kingGame.board[DraughtsEngine.coordsToSquare(0, 9, 10)] = { color: "b", king: false };
  kingGame.turn = "w";
  const kingMoves = DraughtsEngine.getLegalMoves(kingGame);
  assert.equal(kingMoves.length, 8);
});

test("DraughtsEngine timeoutGame sets timeout endReason and winner", () => {
  const game = DraughtsEngine.createGame("international");
  assert.equal(DraughtsEngine.timeoutGame(game, "w"), true);
  assert.equal(game.status, "win");
  assert.equal(game.winner, "b");
  assert.equal(game.endReason, "timeout");
  assert.equal(DraughtsEngine.timeoutGame(game, "b"), false);
});
