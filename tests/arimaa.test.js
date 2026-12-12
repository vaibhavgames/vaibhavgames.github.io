"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const ArimaaEngine = require("../arimaa/engine.js");

test("ArimaaEngine standard setup places 16 pieces per side", () => {
  const game = ArimaaEngine.createGame(true);
  assert.equal(game.phase, "playing");
  assert.equal(game.turn, "g");
  assert.equal(game.stepsLeft, 4);
  assert.equal(game.board.filter((p) => p && p.color === "g").length, 16);
  assert.equal(game.board.filter((p) => p && p.color === "s").length, 16);
});

test("ArimaaEngine enforces freezing and unfreezing", () => {
  const board = Array(64).fill(null);
  const rabbitSq = ArimaaEngine.parseSquare("d4");
  const enemyCatSq = ArimaaEngine.parseSquare("d5");
  const friendDogSq = ArimaaEngine.parseSquare("c4");

  board[rabbitSq] = { color: "g", type: "R" };
  board[enemyCatSq] = { color: "s", type: "C" };
  assert.equal(ArimaaEngine.isFrozen(board, rabbitSq), true);

  board[friendDogSq] = { color: "g", type: "D" };
  assert.equal(ArimaaEngine.isFrozen(board, rabbitSq), false);
});

test("ArimaaEngine resolves trap captures and push/pull actions", () => {
  const game = ArimaaEngine.createGame(true);
  game.board.fill(null);
  game.board[ArimaaEngine.parseSquare("a1")] = { color: "g", type: "R" };
  game.board[ArimaaEngine.parseSquare("h8")] = { color: "s", type: "R" };
  game.board[ArimaaEngine.parseSquare("d3")] = { color: "g", type: "E" };
  game.board[ArimaaEngine.parseSquare("c3")] = { color: "s", type: "R" }; // supported trap? No, s has no friendly neighbor -> let's test pushing from d4 to c3 trap!
  game.board[ArimaaEngine.parseSquare("c3")] = null;
  game.board[ArimaaEngine.parseSquare("d4")] = { color: "s", type: "C" };
  game.board[ArimaaEngine.parseSquare("d3")] = { color: "g", type: "E" };
  game.turnStartBoardKey = ArimaaEngine.boardKey(game.board);

  // Gold Elephant on d3 pushes Silver Cat from d4 -> c4? Let's push d4 -> c4 (requires e4/d4 neighbor) or test d3->c3 pull
  // Put Silver Cat on c3 (with neighbor on b3 so alive), then move neighbor or push Cat onto c3 trap!
  game.board[ArimaaEngine.parseSquare("d4")] = null;
  game.board[ArimaaEngine.parseSquare("c4")] = { color: "s", type: "C" };
  game.board[ArimaaEngine.parseSquare("d4")] = { color: "g", type: "E" };
  game.board[ArimaaEngine.parseSquare("d3")] = null;
  game.turnStartBoardKey = ArimaaEngine.boardKey(game.board);

  const pushAct = {
    kind: "push",
    from: ArimaaEngine.parseSquare("d4"),
    enemySq: ArimaaEngine.parseSquare("c4"),
    enemyTo: ArimaaEngine.parseSquare("c3"),
  };
  const rec = ArimaaEngine.applyAction(game, pushAct);
  assert.ok(rec);
  assert.equal(game.stepsLeft, 2);
  // Silver Cat pushed onto trap c3 with no Silver neighbors is captured!
  assert.equal(game.board[ArimaaEngine.parseSquare("c3")], null);
  assert.equal(game.captured.g.length, 1);
  assert.equal(game.captured.g[0].type, "C");

  // Undo step restores Silver Cat and stepsLeft
  ArimaaEngine.undoStep(game);
  assert.equal(game.stepsLeft, 4);
  assert.ok(game.board[ArimaaEngine.parseSquare("c4")]);
});

test("ArimaaEngine detects Rabbit goal win on endTurn", () => {
  const game = ArimaaEngine.createGame(true);
  game.board.fill(null);
  game.board[ArimaaEngine.parseSquare("a7")] = { color: "g", type: "R" };
  game.board[ArimaaEngine.parseSquare("h1")] = { color: "s", type: "R" };
  game.turnStartBoardKey = ArimaaEngine.boardKey(game.board);

  ArimaaEngine.applyAction(game, {
    kind: "step",
    from: ArimaaEngine.parseSquare("a7"),
    to: ArimaaEngine.parseSquare("a8"),
  });
  ArimaaEngine.endTurn(game, true);
  assert.equal(game.status, "win");
  assert.equal(game.winner, "g");
  assert.equal(game.winReason, "goal");
});
