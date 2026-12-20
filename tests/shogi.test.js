"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Shogi = require("../shogi/engine.js");

test("Shogi initializes standard SFEN with 30 legal opening moves", () => {
  const g = Shogi.createGame();
  assert.equal(Shogi.gameToSfen(g), Shogi.START_SFEN);
  assert.equal(g.turn, "b");
  const legal = Shogi.getLegalMoves(g);
  assert.equal(legal.length, 30);
});

test("Shogi supports captures to hand, drops, promotions, and SFEN round-trip", () => {
  // Position where Sente bishop can capture Gote pawn and promote, plus drop rules
  const g = Shogi.createGameFromSfen("4k4/9/4p4/9/9/9/4P4/1B5R1/4K4 b - 1");
  const bishopCapture = Shogi.parseUsiMove(g, "8h2b+");
  assert.ok(bishopCapture);
  Shogi.makeMove(g, bishopCapture, true);
  assert.equal(g.board[Shogi.usiToSq("2b")].promoted, true);
  assert.equal(g.history[0], "8h2b+");

  assert.equal(Shogi.undoMove(g), true);
  assert.equal(g.turn, "b");

  // Drop rules: nifu prevents dropping a pawn on file 5 (where Sente pawn already exists)
  const dropGame = Shogi.createGameFromSfen("4k4/9/9/9/9/9/4P4/9/4K4 b P 1");
  assert.equal(Shogi.parseUsiMove(dropGame, "P*5e"), null);
  assert.ok(Shogi.parseUsiMove(dropGame, "P*4e"));
  // Dead-end drop forbidden on rank a for Sente pawn
  assert.equal(Shogi.parseUsiMove(dropGame, "P*4a"), null);

  const sfen = Shogi.gameToSfen(dropGame);
  const restored = Shogi.createGameFromSfen(sfen);
  assert.deepEqual(restored.hands.b, ["P"]);
});

test("Shogi AI returns a valid legal move", () => {
  const g = Shogi.createGame();
  const move = Shogi.chooseAiMove(g, "4");
  assert.ok(move);
  const usi = Shogi.moveToUsi(move);
  assert.ok(Shogi.parseUsiMove(g, usi));
});
