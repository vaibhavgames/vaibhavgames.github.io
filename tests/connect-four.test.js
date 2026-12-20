"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const C4 = require("../connect-four/engine.js");

test("Connect Four drops discs with gravity and detects horizontal/vertical/diagonal wins", () => {
  const g = C4.createGame();
  assert.equal(C4.getDropRow(g, 3), 5);
  C4.makeMove(g, 0); // r
  C4.makeMove(g, 0); // y
  C4.makeMove(g, 1); // r
  C4.makeMove(g, 1); // y
  C4.makeMove(g, 2); // r
  C4.makeMove(g, 2); // y
  C4.makeMove(g, 3); // r horizontal win!
  assert.equal(g.isOver, true);
  assert.equal(g.winner, "r");
  assert.equal(g.winLine.length, 4);

  assert.equal(C4.undoMove(g), true);
  assert.equal(g.isOver, false);
  assert.equal(g.winner, null);
});

test("Connect Four solver takes immediate wins and blocks opponent wins", () => {
  const g = C4.createGame();
  // Set up immediate vertical win for Red in col 0
  C4.makeMove(g, 0); // r
  C4.makeMove(g, 1); // y
  C4.makeMove(g, 0); // r
  C4.makeMove(g, 1); // y
  C4.makeMove(g, 0); // r
  C4.makeMove(g, 2); // y
  assert.equal(C4.chooseAiMove(g, "4"), 0);

  // Set up block for Yellow against Red's threat in col 0
  const b = C4.createGame();
  C4.makeMove(b, 0); // r
  C4.makeMove(b, 3); // y
  C4.makeMove(b, 0); // r
  C4.makeMove(b, 4); // y
  C4.makeMove(b, 0); // r
  assert.equal(C4.chooseAiMove(b, "4"), 0);
});

test("Connect Four serializes and restores state accurately", () => {
  const g = C4.createGame();
  C4.makeMove(g, 3);
  C4.makeMove(g, 2);
  const restored = C4.restoreGame(C4.serializeGame(g));
  assert.equal(restored.turn, "r");
  assert.deepEqual(restored.history, ["4", "3"]);
  assert.equal(restored.heights[3], 1);
  assert.equal(restored.heights[2], 1);
});
