"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const TicTacToe = require("../tic-tac-toe/script.js");

test("TicTacToe checkWinner detects winning lines and non-wins", () => {
  assert.equal(TicTacToe.checkWinner(Array(9).fill(null)), null);
  const win = TicTacToe.checkWinner(["X", "X", "X", null, "O", null, "O", null, null]);
  assert.deepEqual(win, { winner: "X", line: [0, 1, 2] });
});

test("TicTacToe Level 8 Unbeatable AI never loses regardless of human moves", () => {
  function verifyAiUnbeatable(board, turn, aiMark) {
    const res = TicTacToe.checkWinner(board);
    if (res) {
      assert.notEqual(res.winner, aiMark === "X" ? "O" : "X", "Level 8 AI should never lose");
      return;
    }
    if (TicTacToe.isBoardFull(board)) return;

    if (turn === aiMark) {
      const move = TicTacToe.chooseAiMove(board.slice(), aiMark, "8");
      assert.notEqual(move, null);
      board[move] = aiMark;
      verifyAiUnbeatable(board, aiMark === "X" ? "O" : "X", aiMark);
      board[move] = null;
    } else {
      const humanMark = aiMark === "X" ? "O" : "X";
      for (const sq of TicTacToe.getAvailableMoves(board)) {
        board[sq] = humanMark;
        verifyAiUnbeatable(board, aiMark, aiMark);
        board[sq] = null;
      }
    }
  }

  verifyAiUnbeatable(Array(9).fill(null), "X", "X");
  verifyAiUnbeatable(Array(9).fill(null), "X", "O");
});
