(function (root) {
  "use strict";

  const COLS = 7;
  const ROWS = 6;
  const CELLS = COLS * ROWS; // 42
  const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

  // Bitboard uses BigInt with 7 bits per column (6 playable rows + 1 empty sentinel bit).
  const HEIGHT = 7n;
  const BOTTOM_MASK = (() => {
    let m = 0n;
    for (let c = 0; c < COLS; c += 1) m |= 1n << (BigInt(c) * HEIGHT);
    return m;
  })();
  const BOARD_MASK = BOTTOM_MASK * ((1n << BigInt(ROWS)) - 1n);

  const AI_LEVELS = {
    "1": { depth: 1, randomRate: 0.72, label: "Novice" },
    "2": { depth: 2, randomRate: 0.42, label: "Beginner" },
    "3": { depth: 3, randomRate: 0.18, label: "Casual" },
    "4": { depth: 4, randomRate: 0.06, label: "Club" },
    "5": { depth: 6, randomRate: 0, label: "Intermediate" },
    "6": { depth: 8, randomRate: 0, label: "Strong" },
    "7": { depth: 10, randomRate: 0, label: "Master" },
    "8": { depth: 12, randomRate: 0, label: "Grandmaster" },
  };

  function opponent(color) {
    return color === "r" ? "y" : "r";
  }

  function createGame() {
    return {
      board: Array(CELLS).fill(null), // row 0 = top, row 5 = bottom
      heights: Array(COLS).fill(0),
      turn: "r",
      history: [], // ["4", "3", ...] 1-indexed column strings
      undoStack: [],
      lastMove: null,
      winLine: [],
      isOver: false,
      winner: null,
      endReason: null,
    };
  }

  function cloneGame(game) {
    return {
      board: game.board.slice(),
      heights: game.heights.slice(),
      turn: game.turn,
      history: game.history.slice(),
      undoStack: game.undoStack.map((u) => ({ ...u })),
      lastMove: game.lastMove,
      winLine: game.winLine.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function getLegalCols(game) {
    if (game.isOver) return [];
    const cols = [];
    for (let c = 0; c < COLS; c += 1) {
      if (game.heights[c] < ROWS) cols.push(c);
    }
    return cols;
  }

  function getDropRow(game, col) {
    if (!Number.isInteger(col) || col < 0 || col >= COLS) return -1;
    if (game.heights[col] >= ROWS) return -1;
    return ROWS - 1 - game.heights[col];
  }

  function findWinLine(board, row, col, color) {
    const dirs = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];
    for (let d = 0; d < dirs.length; d += 1) {
      const dr = dirs[d][0];
      const dc = dirs[d][1];
      const line = [row * COLS + col];
      for (const sgn of [1, -1]) {
        let r = row + dr * sgn;
        let c = col + dc * sgn;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === color) {
          line.push(r * COLS + c);
          r += dr * sgn;
          c += dc * sgn;
        }
      }
      if (line.length >= 4) {
        return line.sort((a, b) => a - b);
      }
    }
    return [];
  }

  function makeMove(game, col, recordUndo = true) {
    if (game.isOver) return null;
    const row = getDropRow(game, col);
    if (row < 0) return null;

    const mover = game.turn;
    const sq = row * COLS + col;
    if (recordUndo) {
      game.undoStack.push({
        sq,
        col,
        row,
        prevTurn: game.turn,
        prevLastMove: game.lastMove,
        prevHistoryLen: game.history.length,
      });
    }

    game.board[sq] = mover;
    game.heights[col] += 1;
    game.lastMove = sq;
    const notation = String(col + 1);
    game.history.push(notation);

    const winLine = findWinLine(game.board, row, col, mover);
    if (winLine.length >= 4) {
      game.isOver = true;
      game.winner = mover;
      game.winLine = winLine;
      game.endReason = "connect4";
    } else if (game.history.length >= CELLS) {
      game.isOver = true;
      game.winner = null;
      game.winLine = [];
      game.endReason = "draw";
    } else {
      game.turn = opponent(mover);
    }

    return { mover, col, row, sq, notation };
  }

  function undoMove(game) {
    const prev = game.undoStack.pop();
    if (!prev) return false;
    game.board[prev.sq] = null;
    game.heights[prev.col] -= 1;
    game.turn = prev.prevTurn;
    game.lastMove = prev.prevLastMove;
    game.history.length = prev.prevHistoryLen;
    game.isOver = false;
    game.winner = null;
    game.winLine = [];
    game.endReason = null;
    return true;
  }

  // ---- Bitboard solver ----

  function hasBitboardWin(pos) {
    // Horizontal
    let m = pos & (pos >> 7n);
    if (m & (m >> 14n)) return true;
    // Diagonal \
    m = pos & (pos >> 6n);
    if (m & (m >> 12n)) return true;
    // Diagonal /
    m = pos & (pos >> 8n);
    if (m & (m >> 16n)) return true;
    // Vertical
    m = pos & (pos >> 1n);
    if (m & (m >> 2n)) return true;
    return false;
  }

  function boardToBitboards(game) {
    let cur = 0n;
    let mask = 0n;
    for (let c = 0; c < COLS; c += 1) {
      for (let h = 0; h < game.heights[c]; h += 1) {
        const row = ROWS - 1 - h;
        const piece = game.board[row * COLS + c];
        if (!piece) continue;
        const bit = 1n << (BigInt(c) * HEIGHT + BigInt(h));
        mask |= bit;
        if (piece === game.turn) cur |= bit;
      }
    }
    return { cur, mask, moves: game.history.length };
  }

  function topMaskCol(col) {
    return (1n << BigInt(ROWS - 1)) << (BigInt(col) * HEIGHT);
  }

  function bottomMaskCol(col) {
    return 1n << (BigInt(col) * HEIGHT);
  }

  function colMask(col) {
    return ((1n << BigInt(ROWS)) - 1n) << (BigInt(col) * HEIGHT);
  }

  function canPlayBit(mask, col) {
    return (mask & topMaskCol(col)) === 0n;
  }

  function playBit(cur, mask, col) {
    const nextCur = cur ^ mask;
    const nextMask = mask | (mask + bottomMaskCol(col));
    return { cur: nextCur, mask: nextMask };
  }

  function isWinningMove(cur, mask, col) {
    const nextPos = cur | ((mask + bottomMaskCol(col)) & colMask(col));
    return hasBitboardWin(nextPos);
  }

  function computeWinningMask(pos, mask) {
    // Vertical
    let r = (pos << 1n) & (pos << 2n) & (pos << 3n);
    // Horizontal
    let p = (pos << 7n) & (pos << 14n);
    r |= p & (pos << 21n);
    r |= p & (pos >> 7n);
    p = (pos >> 7n) & (pos >> 14n);
    r |= p & (pos << 7n);
    r |= p & (pos >> 21n);
    // Diagonal 1
    p = (pos << 6n) & (pos << 12n);
    r |= p & (pos << 18n);
    r |= p & (pos >> 6n);
    p = (pos >> 6n) & (pos >> 12n);
    r |= p & (pos << 6n);
    r |= p & (pos >> 18n);
    // Diagonal 2
    p = (pos << 8n) & (pos << 16n);
    r |= p & (pos << 24n);
    r |= p & (pos >> 8n);
    p = (pos >> 8n) & (pos >> 16n);
    r |= p & (pos << 8n);
    r |= p & (pos >> 24n);

    return r & (BOARD_MASK ^ mask);
  }

  function popcount(x) {
    let n = 0;
    let v = x;
    while (v > 0n) {
      v &= v - 1n;
      n += 1;
    }
    return n;
  }

  function evaluateBitboard(cur, mask) {
    const opp = cur ^ mask;
    let score = 0;
    // Center column bonus
    score += popcount(cur & colMask(3)) * 6;
    score -= popcount(opp & colMask(3)) * 6;
    score += popcount(cur & (colMask(2) | colMask(4))) * 3;
    score -= popcount(opp & (colMask(2) | colMask(4))) * 3;
    // Threats (winning spots)
    const myThreats = computeWinningMask(cur, mask);
    const oppThreats = computeWinningMask(opp, mask);
    score += popcount(myThreats) * 12;
    score -= popcount(oppThreats) * 12;
    // Immediate playable threats (double-threat advantage)
    const playable = (mask + BOTTOM_MASK) & BOARD_MASK;
    score += popcount(myThreats & playable) * 24;
    score -= popcount(oppThreats & playable) * 24;
    return score;
  }

  function solveNegamax(cur, mask, moves, depth, alpha, beta, tt, ctx) {
    if (ctx && (ctx.nodes++ & 2047) === 0 && Date.now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
    if (moves >= CELLS) return 0;

    // Immediate winning move check
    for (let i = 0; i < COL_ORDER.length; i += 1) {
      const c = COL_ORDER[i];
      if (canPlayBit(mask, c) && isWinningMove(cur, mask, c)) {
        return 10000 + (CELLS - moves);
      }
    }

    if (depth <= 0) {
      return evaluateBitboard(cur, mask);
    }

    const key = cur + mask + 1n;
    const keyStr = `${key}:${cur}`;
    const entry = tt.get(keyStr);
    if (entry && entry.depth >= depth) {
      if (entry.flag === 0) return entry.score;
      if (entry.flag === -1 && entry.score <= alpha) return entry.score;
      if (entry.flag === 1 && entry.score >= beta) return entry.score;
    }

    // Only consider non-losing moves if opponent has forced immediate win threat.
    const playableCols = [];
    for (let i = 0; i < COL_ORDER.length; i += 1) {
      const c = COL_ORDER[i];
      if (canPlayBit(mask, c)) playableCols.push(c);
    }
    if (playableCols.length === 0) return 0;

    const origAlpha = alpha;
    let best = -Infinity;

    for (let i = 0; i < playableCols.length; i += 1) {
      const c = playableCols[i];
      const next = playBit(cur, mask, c);
      const val = -solveNegamax(next.cur, next.mask, moves + 1, depth - 1, -beta, -alpha, tt, ctx);
      if (ctx && ctx.aborted) return 0;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (tt.size < 120000) {
      const flag = best <= origAlpha ? -1 : best >= beta ? 1 : 0;
      tt.set(keyStr, { depth, score: best, flag });
    }
    return best;
  }

  function chooseAiMove(game, difficulty = "4") {
    const legal = getLegalCols(game);
    if (legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    const key = String(difficulty || "4");
    const cfg = AI_LEVELS[key] || AI_LEVELS["4"];
    const { cur, mask, moves } = boardToBitboards(game);

    // Always take an immediate win on levels 2+
    if (key !== "1") {
      for (const c of COL_ORDER) {
        if (canPlayBit(mask, c) && isWinningMove(cur, mask, c)) return c;
      }
    }

    if (cfg.randomRate > 0 && Math.random() < cfg.randomRate) {
      return legal[Math.floor(Math.random() * legal.length)];
    }

    // Block opponent immediate win on levels 3+
    if (Number(key) >= 3) {
      const oppCur = cur ^ mask;
      for (const c of COL_ORDER) {
        if (canPlayBit(mask, c) && isWinningMove(oppCur, mask, c)) return c;
      }
    }

    const tt = new Map();
    const maxDepth = cfg.depth;
    const budgetMs = Number(key) >= 7 ? 450 : 250;
    const ctx = { deadline: Date.now() + budgetMs, aborted: false, nodes: 0 };
    const startDepth = maxDepth > 6 ? 6 : maxDepth;
    let bestCols = [COL_ORDER.find((c) => canPlayBit(mask, c)) ?? legal[0]];

    for (let depth = startDepth; depth <= maxDepth; depth += 1) {
      ctx.aborted = false;
      let bestScore = -Infinity;
      let iterCols = [];

      for (let i = 0; i < COL_ORDER.length; i += 1) {
        const c = COL_ORDER[i];
        if (!canPlayBit(mask, c)) continue;
        const next = playBit(cur, mask, c);
        const score = -solveNegamax(next.cur, next.mask, moves + 1, depth - 1, -Infinity, Infinity, tt, ctx);
        if (ctx.aborted) break;
        if (score > bestScore) {
          bestScore = score;
          iterCols = [c];
        } else if (score === bestScore) {
          iterCols.push(c);
        }
      }

      if (ctx.aborted) break;
      if (iterCols.length > 0) bestCols = iterCols;
      if (bestScore >= 10000) break;
    }

    return bestCols[Math.floor(Math.random() * bestCols.length)] ?? legal[0];
  }

  function cloneUndoEntry(u) {
    if (!u || !Number.isInteger(u.sq) || !Number.isInteger(u.col) || !Number.isInteger(u.row)) return null;
    if (u.sq < 0 || u.sq >= CELLS || u.col < 0 || u.col >= COLS || u.row < 0 || u.row >= ROWS) return null;
    return {
      sq: u.sq,
      col: u.col,
      row: u.row,
      prevTurn: u.prevTurn === "y" ? "y" : "r",
      prevLastMove: Number.isInteger(u.prevLastMove) ? u.prevLastMove : null,
      prevHistoryLen: Number.isFinite(u.prevHistoryLen) && u.prevHistoryLen >= 0 ? u.prevHistoryLen : 0,
    };
  }

  function serializeGame(game) {
    return {
      board: game.board.slice(),
      heights: game.heights.slice(),
      turn: game.turn,
      history: game.history.slice(),
      undoStack: Array.isArray(game.undoStack) ? game.undoStack.slice(-CELLS).map(cloneUndoEntry).filter(Boolean) : [],
      lastMove: game.lastMove,
      winLine: game.winLine.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function computeHeightsFromBoard(board) {
    const heights = Array(COLS).fill(0);
    for (let c = 0; c < COLS; c += 1) {
      let count = 0;
      for (let r = ROWS - 1; r >= 0; r -= 1) {
        if (board[r * COLS + c]) count += 1;
      }
      heights[c] = count;
    }
    return heights;
  }

  function restoreGame(raw) {
    if (!raw || !Array.isArray(raw.board) || raw.board.length !== CELLS) {
      return createGame();
    }
    const board = raw.board.slice();
    const validHeights =
      Array.isArray(raw.heights) &&
      raw.heights.length === COLS &&
      raw.heights.every((h) => Number.isInteger(h) && h >= 0 && h <= ROWS);
    return {
      board,
      heights: validHeights ? raw.heights.slice() : computeHeightsFromBoard(board),
      turn: raw.turn === "y" ? "y" : "r",
      history: Array.isArray(raw.history) ? raw.history.slice() : [],
      undoStack: Array.isArray(raw.undoStack) ? raw.undoStack.slice(-CELLS).map(cloneUndoEntry).filter(Boolean) : [],
      lastMove: Number.isInteger(raw.lastMove) ? raw.lastMove : null,
      winLine: Array.isArray(raw.winLine) ? raw.winLine.slice() : [],
      isOver: Boolean(raw.isOver),
      winner: raw.winner || null,
      endReason: raw.endReason || null,
    };
  }

  const api = {
    COLS,
    ROWS,
    CELLS,
    AI_LEVELS,
    opponent,
    createGame,
    cloneGame,
    getLegalCols,
    getDropRow,
    makeMove,
    undoMove,
    hasBitboardWin,
    chooseAiMove,
    serializeGame,
    restoreGame,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.ConnectFourEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
