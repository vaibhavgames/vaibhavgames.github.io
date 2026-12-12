"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const DraughtsEngine = require("../draughts/engine.js");

test("DraughtsEngine English 8x8 initializes 12 pieces per side and 7 opening moves", () => {
  const game = DraughtsEngine.createGame("english");
  assert.equal(game.turn, "b");
  assert.equal(game.board.filter((p) => p && p.color === "b").length, 12);
  assert.equal(game.board.filter((p) => p && p.color === "w").length, 12);
  assert.equal(DraughtsEngine.getLegalMoves(game).length, 7);
});

test("DraughtsEngine English 8x8 enforces mandatory capture and undo restores state", () => {
  const game = DraughtsEngine.createGame("english");
  game.board.fill(null);
  // Black man at sq 37 (row 4, col 5) can jump White man at sq 28 (row 3, col 4) onto sq 19 (row 2, col 3)
  const bSq = DraughtsEngine.coordsToSquare(4, 5, 8);
  const wSq = DraughtsEngine.coordsToSquare(3, 4, 8);
  const quietSq = DraughtsEngine.coordsToSquare(5, 0, 8);
  game.board[bSq] = { color: "b", king: false };
  game.board[wSq] = { color: "w", king: false };
  game.board[quietSq] = { color: "b", king: false };
  game.turn = "b";

  assert.equal(DraughtsEngine.hasMandatoryCapture(game), true);
  const moves = DraughtsEngine.getLegalMoves(game);
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0].captures, [wSq]);

  DraughtsEngine.makeMove(game, moves[0], true);
  assert.equal(game.board[wSq], null);
  assert.equal(game.captured.b.length, 1);

  DraughtsEngine.undoMove(game, true);
  assert.equal(game.turn, "b");
  assert.ok(game.board[wSq] && game.board[wSq].color === "w");
  assert.equal(game.captured.b.length, 0);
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
  const game = DraughtsEngine.createGame("english");
  assert.equal(DraughtsEngine.timeoutGame(game, "b"), true);
  assert.equal(game.status, "win");
  assert.equal(game.winner, "w");
  assert.equal(game.endReason, "timeout");
  assert.equal(DraughtsEngine.timeoutGame(game, "w"), false);
});
