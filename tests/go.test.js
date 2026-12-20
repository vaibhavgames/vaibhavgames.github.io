"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Go = require("../go/engine.js");

test("Go captures surrounded stones, prevents suicide, and enforces simple Ko", () => {
  const g = Go.createGame(9);
  // Surround White stone at B2 (row 7, col 1)
  const wSq = Go.parseCoord("B2", 9);
  g.board[wSq] = "w";
  g.board[Go.parseCoord("A2", 9)] = "b";
  g.board[Go.parseCoord("B3", 9)] = "b";
  g.board[Go.parseCoord("B1", 9)] = "b";
  g.turn = "b";
  const rec = Go.makeMove(g, Go.parseCoord("C2", 9), true);
  assert.ok(rec);
  assert.equal(rec.captured.length, 1);
  assert.equal(g.board[wSq], null);
  assert.equal(g.captures.b, 1);

  // Suicide prevention: White cannot play back into A1 surrounded by Black
  const s = Go.createGame(9);
  s.board[Go.parseCoord("A2", 9)] = "b";
  s.board[Go.parseCoord("B1", 9)] = "b";
  s.turn = "w";
  assert.equal(Go.isLegalMove(s, Go.parseCoord("A1", 9), "w"), false);

  // Simple Ko rule: after Black captures single White stone in ko shape, immediate recapture is illegal
  const ko = Go.createGame(9);
  ko.board[Go.parseCoord("C5", 9)] = "b";
  ko.board[Go.parseCoord("D6", 9)] = "b";
  ko.board[Go.parseCoord("D4", 9)] = "b";
  ko.board[Go.parseCoord("E6", 9)] = "w";
  ko.board[Go.parseCoord("E4", 9)] = "w";
  ko.board[Go.parseCoord("F5", 9)] = "w";
  ko.board[Go.parseCoord("D5", 9)] = "w";
  ko.turn = "b";
  const koCap = Go.makeMove(ko, Go.parseCoord("E5", 9), true);
  assert.ok(koCap);
  assert.equal(koCap.captured.length, 1);
  assert.equal(Go.isLegalMove(ko, Go.parseCoord("D5", 9), "w"), false);
});

test("Go double pass enters scoring phase, toggles dead groups, and finalizes area score", () => {
  const g = Go.createGame(9);
  Go.makeMove(g, Go.parseCoord("E5", 9), true);
  Go.passTurn(g, true);
  assert.equal(g.phase, "playing");
  Go.passTurn(g, true);
  assert.equal(g.phase, "scoring");
  assert.ok(g.score);
  // 1 Black stone + 80 Black territory = 81 vs White 0 + 6.5 komi
  assert.equal(g.score.bTotal, 81);
  assert.equal(g.score.wTotal, 6.5);
  assert.equal(Go.finalizeScoring(g), true);
  assert.equal(g.isOver, true);
  assert.equal(g.winner, "b");
});

test("Go AI chooses a legal move on 9x9 and 13x13", () => {
  const g9 = Go.createGame(9);
  const m9 = Go.chooseAiMove(g9, "4");
  assert.ok(Number.isInteger(m9));
  assert.equal(Go.isLegalMove(g9, m9), true);

  const g13 = Go.createGame(13);
  const m13 = Go.chooseAiMove(g13, "3");
  assert.ok(Number.isInteger(m13));
  assert.equal(Go.isLegalMove(g13, m13), true);
});
