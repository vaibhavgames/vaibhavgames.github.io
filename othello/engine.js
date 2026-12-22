(function (root) {
  "use strict";

  const SIZE = 8;
  const FILES = "abcdefgh";
  const DIRS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1],
  ];

  const POS_WEIGHTS = [
    120, -25,  20,   5,   5,  20, -25, 120,
    -25, -45,  -5,  -5,  -5,  -5, -45, -25,
     20,  -5,  15,   3,   3,  15,  -5,  20,
      5,  -5,   3,   3,   3,   3,  -5,   5,
      5,  -5,   3,   3,   3,   3,  -5,   5,
     20,  -5,  15,   3,   3,  15,  -5,  20,
    -25, -45,  -5,  -5,  -5,  -5, -45, -25,
    120, -25,  20,   5,   5,  20, -25, 120,
  ];

  const CORNERS = [0, 7, 56, 63];
  const CORNER_ADJ = {
    0: [1, 8, 9],
    7: [6, 14, 15],
    56: [48, 49, 57],
    63: [54, 55, 62],
  };

  const AI_LEVELS = {
    "1": { depth: 1, randomRate: 0.75, endgameSolve: 0, label: "Novice" },
    "2": { depth: 2, randomRate: 0.45, endgameSolve: 0, label: "Beginner" },
    "3": { depth: 2, randomRate: 0.2, endgameSolve: 4, label: "Casual" },
    "4": { depth: 3, randomRate: 0.08, endgameSolve: 6, label: "Club" },
    "5": { depth: 4, randomRate: 0.02, endgameSolve: 8, label: "Intermediate" },
    "6": { depth: 5, randomRate: 0, endgameSolve: 10, label: "Strong" },
    "7": { depth: 6, randomRate: 0, endgameSolve: 11, label: "Master" },
    "8": { depth: 7, randomRate: 0, endgameSolve: 12, label: "Grandmaster" },
  };

  function opponent(color) {
    return color === "b" ? "w" : "b";
  }

  function squareToCoords(sq) {
    return { row: Math.floor(sq / SIZE), col: sq % SIZE };
  }

  function coordsToSquare(row, col) {
    return row * SIZE + col;
  }

  function squareToNotation(sq) {
    if (!Number.isInteger(sq) || sq < 0 || sq >= 64) return "pass";
    const { row, col } = squareToCoords(sq);
    return `${FILES[col]}${row + 1}`;
  }

  function parseSquare(str) {
    const clean = String(str || "").trim().toLowerCase();
    const m = clean.match(/^([a-h])([1-8])$/);
    if (!m) return null;
    const col = FILES.indexOf(m[1]);
    const row = Number(m[2]) - 1;
    return coordsToSquare(row, col);
  }

  function createGame() {
    const board = Array(64).fill(null);
    // Standard Othello start: d4=W, e4=B, d5=B, e5=W (rank 1 top)
    board[coordsToSquare(3, 3)] = "w";
    board[coordsToSquare(3, 4)] = "b";
    board[coordsToSquare(4, 3)] = "b";
    board[coordsToSquare(4, 4)] = "w";

    return {
      board,
      turn: "b",
      history: [],
      undoStack: [],
      consecutivePasses: 0,
      lastMove: null,
      lastFlips: [],
      isOver: false,
      winner: null,
      endReason: null,
    };
  }

  function cloneGame(game) {
    return {
      board: game.board.slice(),
      turn: game.turn,
      history: game.history.slice(),
      undoStack: game.undoStack.map((u) => ({
        board: u.board.slice(),
        turn: u.turn,
        consecutivePasses: u.consecutivePasses,
        lastMove: u.lastMove,
        lastFlips: u.lastFlips.slice(),
        isOver: u.isOver,
        winner: u.winner,
        endReason: u.endReason,
        historyLen: u.historyLen,
      })),
      consecutivePasses: game.consecutivePasses,
      lastMove: game.lastMove,
      lastFlips: game.lastFlips.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function getFlipsForSquare(board, sq, color) {
    if (board[sq] !== null) return [];
    const opp = opponent(color);
    const { row, col } = squareToCoords(sq);
    const flips = [];

    for (let d = 0; d < DIRS.length; d += 1) {
      const dr = DIRS[d][0];
      const dc = DIRS[d][1];
      let r = row + dr;
      let c = col + dc;
      const line = [];

      while (r >= 0 && r < SIZE && c >= 0 && c < SIZE) {
        const idx = r * SIZE + c;
        const piece = board[idx];
        if (piece === opp) {
          line.push(idx);
          r += dr;
          c += dc;
        } else if (piece === color && line.length > 0) {
          for (let i = 0; i < line.length; i += 1) flips.push(line[i]);
          break;
        } else {
          break;
        }
      }
    }
    return flips;
  }

  function getLegalMovesForBoard(board, color) {
    const moves = [];
    for (let sq = 0; sq < 64; sq += 1) {
      if (board[sq] !== null) continue;
      const flips = getFlipsForSquare(board, sq, color);
      if (flips.length > 0) {
        moves.push({ sq, flips, notation: squareToNotation(sq) });
      }
    }
    return moves;
  }

  function getLegalMoves(game, color = game.turn) {
    if (game.isOver) return [];
    return getLegalMovesForBoard(game.board, color);
  }

  function countDiscs(board) {
    let b = 0;
    let w = 0;
    let empty = 0;
    for (let i = 0; i < 64; i += 1) {
      if (board[i] === "b") b += 1;
      else if (board[i] === "w") w += 1;
      else empty += 1;
    }
    return { b, w, empty };
  }

  function finishByScore(game, reason = "completed") {
    const counts = countDiscs(game.board);
    game.isOver = true;
    game.endReason = reason;
    if (counts.b > counts.w) game.winner = "b";
    else if (counts.w > counts.b) game.winner = "w";
    else game.winner = null;
  }

  function pushUndo(game) {
    game.undoStack.push({
      board: game.board.slice(),
      turn: game.turn,
      consecutivePasses: game.consecutivePasses,
      lastMove: game.lastMove,
      lastFlips: game.lastFlips.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
      historyLen: game.history.length,
    });
  }

  function passTurn(game, recordUndo = true) {
    if (game.isOver) return null;
    if (recordUndo) pushUndo(game);
    const mover = game.turn;
    game.history.push("pass");
    game.consecutivePasses += 1;
    game.lastMove = null;
    game.lastFlips = [];
    game.turn = opponent(mover);
    if (game.consecutivePasses >= 2) {
      finishByScore(game, "double_pass");
    }
    return { mover, pass: true, notation: "pass", flips: [] };
  }

  function makeMove(game, moveOrSq, recordUndo = true) {
    if (game.isOver) return null;
    const sq = typeof moveOrSq === "number" ? moveOrSq : moveOrSq && moveOrSq.sq;
    if (!Number.isInteger(sq) || sq < 0 || sq >= 64) return null;

    const flips =
      moveOrSq && Array.isArray(moveOrSq.flips) && moveOrSq.flips.length > 0
        ? moveOrSq.flips
        : getFlipsForSquare(game.board, sq, game.turn);
    if (flips.length === 0) return null;

    if (recordUndo) pushUndo(game);

    const mover = game.turn;
    game.board[sq] = mover;
    for (let i = 0; i < flips.length; i += 1) {
      game.board[flips[i]] = mover;
    }

    const notation = squareToNotation(sq);
    game.history.push(notation);
    game.lastMove = sq;
    game.lastFlips = flips.slice();
    game.consecutivePasses = 0;
    game.turn = opponent(mover);

    const counts = countDiscs(game.board);
    if (counts.empty === 0 || counts.b === 0 || counts.w === 0) {
      finishByScore(game, counts.empty === 0 ? "board_full" : "wipeout");
    } else if (getLegalMovesForBoard(game.board, game.turn).length === 0) {
      if (getLegalMovesForBoard(game.board, mover).length === 0) {
        finishByScore(game, "no_moves");
      }
    }

    return { mover, sq, flips: flips.slice(), notation, pass: false };
  }

  function undoMove(game) {
    const prev = game.undoStack.pop();
    if (!prev) return false;
    game.board = prev.board;
    game.turn = prev.turn;
    game.consecutivePasses = prev.consecutivePasses;
    game.lastMove = prev.lastMove;
    game.lastFlips = prev.lastFlips;
    game.isOver = prev.isOver;
    game.winner = prev.winner;
    game.endReason = prev.endReason;
    game.history.length = prev.historyLen;
    return true;
  }

  function evaluateBoard(board, color) {
    const opp = opponent(color);
    const counts = countDiscs(board);
    const myCount = color === "b" ? counts.b : counts.w;
    const oppCount = color === "b" ? counts.w : counts.b;

    if (counts.empty === 0 || myCount === 0 || oppCount === 0) {
      if (myCount > oppCount) return 100000 + (myCount - oppCount) * 10;
      if (oppCount > myCount) return -100000 - (oppCount - myCount) * 10;
      return 0;
    }

    let posScore = 0;
    for (let sq = 0; sq < 64; sq += 1) {
      const p = board[sq];
      if (p === color) posScore += POS_WEIGHTS[sq];
      else if (p === opp) posScore -= POS_WEIGHTS[sq];
    }

    // Remove X/C-square penalty when the adjacent corner belongs to the same side.
    for (const c of CORNERS) {
      const owner = board[c];
      if (!owner) continue;
      for (const adj of CORNER_ADJ[c]) {
        const adjOwner = board[adj];
        if (adjOwner !== owner) continue;
        const bonus = POS_WEIGHTS[adj] < 0 ? -POS_WEIGHTS[adj] + 15 : 10;
        if (adjOwner === color) posScore += bonus;
        else if (adjOwner === opp) posScore -= bonus;
      }
    }

    const myMoves = getLegalMovesForBoard(board, color).length;
    const oppMoves = getLegalMovesForBoard(board, opp).length;
    const mobility = (myMoves + oppMoves) > 0
      ? 100 * (myMoves - oppMoves) / (myMoves + oppMoves)
      : 0;

    // Disc count matters mostly in the endgame; early game favors mobility/corners.
    const discPhase = counts.empty < 18 ? 2.5 : counts.empty < 36 ? 0.25 : -0.3;
    const discDiff = myCount - oppCount;
    const cornerDiff =
      CORNERS.reduce((acc, c) => acc + (board[c] === color ? 1 : board[c] === opp ? -1 : 0), 0);

    return posScore + mobility * 1.15 + discDiff * discPhase + cornerDiff * 60;
  }

  function evaluateEndgame(board, color) {
    const counts = countDiscs(board);
    const diff = color === "b" ? counts.b - counts.w : counts.w - counts.b;
    return diff * 1000;
  }

  function applyOnCopy(board, sq, flips, color) {
    const next = board.slice();
    next[sq] = color;
    for (let i = 0; i < flips.length; i += 1) next[flips[i]] = color;
    return next;
  }

  function orderMoves(moves) {
    return moves.slice().sort((a, b) => POS_WEIGHTS[b.sq] - POS_WEIGHTS[a.sq]);
  }

  function boardKey(board, color, passedPrev) {
    let s = color + (passedPrev ? "1" : "0");
    for (let i = 0; i < 64; i += 1) {
      s += board[i] || ".";
    }
    return s;
  }

  function negamax(board, color, depth, alpha, beta, exactMode, passedPrev, tt, ctx) {
    if (ctx && (ctx.nodes++ & 1023) === 0 && Date.now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }

    const legal = getLegalMovesForBoard(board, color);
    if (legal.length === 0) {
      if (passedPrev) {
        return evaluateEndgame(board, color);
      }
      return -negamax(board, opponent(color), depth, -beta, -alpha, exactMode, true, tt, ctx);
    }

    if (depth <= 0) {
      return exactMode ? evaluateEndgame(board, color) : evaluateBoard(board, color);
    }

    const key = tt ? boardKey(board, color, passedPrev) : null;
    if (tt) {
      const cached = tt.get(key);
      if (cached && cached.depth >= depth && cached.exact === exactMode) {
        if (cached.flag === 0) return cached.score;
        if (cached.flag === -1 && cached.score <= alpha) return cached.score;
        if (cached.flag === 1 && cached.score >= beta) return cached.score;
      }
    }

    const origAlpha = alpha;
    const ordered = orderMoves(legal);
    let best = -Infinity;

    for (let i = 0; i < ordered.length; i += 1) {
      const m = ordered[i];
      const next = applyOnCopy(board, m.sq, m.flips, color);
      const val = -negamax(next, opponent(color), depth - 1, -beta, -alpha, exactMode, false, tt, ctx);
      if (ctx && ctx.aborted) return 0;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (tt && tt.size < 100000) {
      const flag = best <= origAlpha ? -1 : best >= beta ? 1 : 0;
      tt.set(key, { depth, score: best, flag, exact: exactMode });
    }
    return best;
  }

  function chooseAiMove(game, difficulty = "4") {
    const legal = getLegalMoves(game);
    if (legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    const key = String(difficulty || "4");
    const cfg = AI_LEVELS[key] || AI_LEVELS["4"];
    if (cfg.randomRate > 0 && Math.random() < cfg.randomRate) {
      return legal[Math.floor(Math.random() * legal.length)];
    }

    const { empty } = countDiscs(game.board);
    const exactMode = cfg.endgameSolve > 0 && empty <= cfg.endgameSolve;
    const maxDepth = exactMode ? empty : cfg.depth;
    const budgetMs = Number(key) >= 8 ? 450 : Number(key) >= 7 ? 320 : 250;
    const ctx = { deadline: Date.now() + budgetMs, aborted: false, nodes: 0 };
    const tt = new Map();

    const ordered = orderMoves(legal);
    let bestMoves = [ordered[0]];
    const startDepth = maxDepth > 4 ? Math.min(4, maxDepth) : maxDepth;

    for (let depth = startDepth; depth <= maxDepth; depth += 1) {
      const isExactIter = exactMode && depth === empty;
      ctx.aborted = false;
      let alpha = -Infinity;
      let bestScore = -Infinity;
      let iterMoves = [];

      for (let i = 0; i < ordered.length; i += 1) {
        const m = ordered[i];
        const next = applyOnCopy(game.board, m.sq, m.flips, game.turn);
        // Tightened alpha search after first move when we only need the best move(s).
        const score = -negamax(next, opponent(game.turn), depth - 1, -Infinity, -(alpha - 1e-5), isExactIter, false, tt, ctx);
        if (ctx.aborted) break;
        if (score > bestScore + 1e-6) {
          bestScore = score;
          alpha = score;
          iterMoves = [m];
        } else if (Math.abs(score - bestScore) <= 1e-6) {
          iterMoves.push(m);
        }
      }

      if (ctx.aborted) break;
      if (iterMoves.length > 0) bestMoves = iterMoves;
      if (Date.now() >= ctx.deadline) break;
    }

    return bestMoves[Math.floor(Math.random() * bestMoves.length)] || ordered[0];
  }

  function cloneUndoEntry(u) {
    if (!u || !Array.isArray(u.board) || u.board.length !== 64) return null;
    return {
      board: u.board.slice(),
      turn: u.turn === "w" ? "w" : "b",
      consecutivePasses: Number.isFinite(u.consecutivePasses) ? u.consecutivePasses : 0,
      lastMove: Number.isInteger(u.lastMove) ? u.lastMove : null,
      lastFlips: Array.isArray(u.lastFlips) ? u.lastFlips.slice() : [],
      isOver: Boolean(u.isOver),
      winner: u.winner || null,
      endReason: u.endReason || null,
      historyLen: Number.isFinite(u.historyLen) && u.historyLen >= 0 ? u.historyLen : 0,
    };
  }

  function serializeGame(game) {
    return {
      board: game.board.slice(),
      turn: game.turn,
      history: game.history.slice(),
      undoStack: Array.isArray(game.undoStack) ? game.undoStack.slice(-120).map(cloneUndoEntry).filter(Boolean) : [],
      consecutivePasses: game.consecutivePasses,
      lastMove: game.lastMove,
      lastFlips: game.lastFlips.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function restoreGame(raw) {
    if (!raw || !Array.isArray(raw.board) || raw.board.length !== 64) {
      return createGame();
    }
    return {
      board: raw.board.slice(),
      turn: raw.turn === "w" ? "w" : "b",
      history: Array.isArray(raw.history) ? raw.history.slice() : [],
      undoStack: Array.isArray(raw.undoStack) ? raw.undoStack.slice(-120).map(cloneUndoEntry).filter(Boolean) : [],
      consecutivePasses: Number.isFinite(raw.consecutivePasses) ? raw.consecutivePasses : 0,
      lastMove: Number.isInteger(raw.lastMove) ? raw.lastMove : null,
      lastFlips: Array.isArray(raw.lastFlips) ? raw.lastFlips.slice() : [],
      isOver: Boolean(raw.isOver),
      winner: raw.winner || null,
      endReason: raw.endReason || null,
    };
  }

  const api = {
    SIZE,
    FILES,
    AI_LEVELS,
    opponent,
    squareToCoords,
    coordsToSquare,
    squareToNotation,
    parseSquare,
    createGame,
    cloneGame,
    getFlipsForSquare,
    getLegalMoves,
    countDiscs,
    makeMove,
    passTurn,
    undoMove,
    evaluateBoard,
    chooseAiMove,
    serializeGame,
    restoreGame,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.OthelloEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
