"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Othello = require("../othello/engine.js");

test("Othello initializes standard 4-disc position with 4 legal moves for Black", () => {
  const g = Othello.createGame();
  const counts = Othello.countDiscs(g.board);
  assert.equal(counts.b, 2);
  assert.equal(counts.w, 2);
  assert.equal(g.turn, "b");
  const legal = Othello.getLegalMoves(g).map((m) => m.notation).sort();
  assert.deepEqual(legal, ["c4", "d3", "e6", "f5"]);
});

test("Othello flips sandwiched discs, supports undo, and serializes/restores cleanly", () => {
  const g = Othello.createGame();
  const rec = Othello.makeMove(g, Othello.parseSquare("d3"), true);
  assert.ok(rec);
  assert.deepEqual(rec.flips.map(Othello.squareToNotation), ["d4"]);
  const counts = Othello.countDiscs(g.board);
  assert.equal(counts.b, 4);
  assert.equal(counts.w, 1);

  const saved = Othello.serializeGame(g);
  const restored = Othello.restoreGame(saved);
  assert.deepEqual(Othello.countDiscs(restored.board), counts);
  assert.equal(restored.turn, "w");

  assert.equal(Othello.undoMove(g), true);
  assert.deepEqual(Othello.countDiscs(g.board), { b: 2, w: 2, empty: 60 });
  assert.equal(g.turn, "b");
});

test("Othello detects double pass end condition and AI returns legal moves", () => {
  const g = Othello.createGame();
  Othello.passTurn(g, true);
  assert.equal(g.isOver, false);
  Othello.passTurn(g, true);
  assert.equal(g.isOver, true);
  assert.equal(g.endReason, "double_pass");
  assert.equal(g.winner, null);

  const fresh = Othello.createGame();
  const aiMove = Othello.chooseAiMove(fresh, "4");
  assert.ok(aiMove);
  const legalSqs = new Set(Othello.getLegalMoves(fresh).map((m) => m.sq));
  assert.ok(legalSqs.has(aiMove.sq));
});
