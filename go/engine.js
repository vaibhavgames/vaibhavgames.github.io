(function (root) {
  "use strict";

  const COLS = "ABCDEFGHJKLMNOPQRST";
  const KOMI = 6.5;

  const HOSHI = {
    9: [
      [2, 2], [2, 6], [4, 4], [6, 2], [6, 6],
    ],
    13: [
      [3, 3], [3, 9], [6, 6], [9, 3], [9, 9],
      [3, 6], [6, 3], [6, 9], [9, 6],
    ],
  };

  const AI_LEVELS = {
    "1": { randomRate: 0.72, playouts: 0, candidates: 12, label: "Novice" },
    "2": { randomRate: 0.42, playouts: 0, candidates: 12, label: "Beginner" },
    "3": { randomRate: 0.16, playouts: 10, candidates: 10, label: "Casual" },
    "4": { randomRate: 0.05, playouts: 18, candidates: 12, label: "Club" },
    "5": { randomRate: 0, playouts: 32, candidates: 14, label: "Intermediate" },
    "6": { randomRate: 0, playouts: 48, candidates: 16, label: "Strong" },
    "7": { randomRate: 0, playouts: 72, candidates: 18, label: "Master" },
    "8": { randomRate: 0, playouts: 100, candidates: 20, label: "Grandmaster" },
  };

  function opponent(color) {
    return color === "b" ? "w" : "b";
  }

  function sqToCoords(sq, size) {
    return { row: Math.floor(sq / size), col: sq % size };
  }

  function coordsToSq(row, col, size) {
    return row * size + col;
  }

  function sqToCoord(sq, size) {
    if (!Number.isInteger(sq) || sq < 0 || sq >= size * size) return "pass";
    const { row, col } = sqToCoords(sq, size);
    return `${COLS[col]}${size - row}`;
  }

  function parseCoord(str, size) {
    const clean = String(str || "").trim().toUpperCase();
    if (clean === "PASS" || clean === "--") return null;
    const m = clean.match(/^([A-T])(\d{1,2})$/);
    if (!m) return null;
    const col = COLS.indexOf(m[1]);
    const rank = Number(m[2]);
    const row = size - rank;
    if (col < 0 || col >= size || row < 0 || row >= size) return null;
    return coordsToSq(row, col, size);
  }

  function getNeighbors(sq, size) {
    const r = Math.floor(sq / size);
    const c = sq % size;
    const out = [];
    if (r > 0) out.push(sq - size);
    if (r < size - 1) out.push(sq + size);
    if (c > 0) out.push(sq - 1);
    if (c < size - 1) out.push(sq + 1);
    return out;
  }

  function boardKey(board) {
    let s = "";
    for (let i = 0; i < board.length; i += 1) {
      s += board[i] || ".";
    }
    return s;
  }

  function createGame(size = 9) {
    const validSize = size === 13 ? 13 : 9;
    const board = Array(validSize * validSize).fill(null);
    return {
      size: validSize,
      komi: KOMI,
      board,
      turn: "b",
      captures: { b: 0, w: 0 },
      history: [],
      undoStack: [],
      consecutivePasses: 0,
      prevBoardKey: null,
      positionKeys: [boardKey(board)],
      lastMove: null,
      phase: "playing", // "playing" | "scoring" | "finished"
      deadStones: [],
      score: null,
      isOver: false,
      winner: null,
      endReason: null,
    };
  }

  function cloneGame(game) {
    return {
      size: game.size,
      komi: game.komi,
      board: game.board.slice(),
      turn: game.turn,
      captures: { b: game.captures.b, w: game.captures.w },
      history: game.history.slice(),
      undoStack: [],
      consecutivePasses: game.consecutivePasses,
      prevBoardKey: game.prevBoardKey,
      positionKeys: Array.isArray(game.positionKeys) ? game.positionKeys.slice() : [],
      lastMove: game.lastMove,
      phase: game.phase,
      deadStones: game.deadStones.slice(),
      score: game.score ? { ...game.score, territory: game.score.territory.slice() } : null,
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function getGroupAndLiberties(board, startSq, size) {
    const color = board[startSq];
    if (!color) return { stones: [], liberties: 0 };

    const total = size * size;
    const visited = new Uint8Array(total);
    const libSeen = new Uint8Array(total);
    visited[startSq] = 1;
    const stack = [startSq];
    const stones = [];
    let liberties = 0;

    while (stack.length > 0) {
      const sq = stack.pop();
      stones.push(sq);
      const r = Math.floor(sq / size);
      const c = sq % size;
      if (r > 0) {
        const n = sq - size;
        const v = board[n];
        if (v === null) { if (!libSeen[n]) { libSeen[n] = 1; liberties += 1; } }
        else if (v === color && !visited[n]) { visited[n] = 1; stack.push(n); }
      }
      if (r < size - 1) {
        const n = sq + size;
        const v = board[n];
        if (v === null) { if (!libSeen[n]) { libSeen[n] = 1; liberties += 1; } }
        else if (v === color && !visited[n]) { visited[n] = 1; stack.push(n); }
      }
      if (c > 0) {
        const n = sq - 1;
        const v = board[n];
        if (v === null) { if (!libSeen[n]) { libSeen[n] = 1; liberties += 1; } }
        else if (v === color && !visited[n]) { visited[n] = 1; stack.push(n); }
      }
      if (c < size - 1) {
        const n = sq + 1;
        const v = board[n];
        if (v === null) { if (!libSeen[n]) { libSeen[n] = 1; liberties += 1; } }
        else if (v === color && !visited[n]) { visited[n] = 1; stack.push(n); }
      }
    }

    return { stones, liberties };
  }

  function tryPlaceStone(board, sq, color, size, koKey = null, superkoKeys = null) {
    if (sq < 0 || sq >= size * size || board[sq] !== null) return null;
    const next = board.slice();
    next[sq] = color;
    const opp = opponent(color);
    const captured = [];
    const neigh = getNeighbors(sq, size);
    const checked = new Uint8Array(size * size);

    for (let i = 0; i < neigh.length; i += 1) {
      const n = neigh[i];
      if (next[n] !== opp || checked[n]) continue;
      const grp = getGroupAndLiberties(next, n, size);
      for (let j = 0; j < grp.stones.length; j += 1) checked[grp.stones[j]] = 1;
      if (grp.liberties === 0) {
        for (let j = 0; j < grp.stones.length; j += 1) {
          const s = grp.stones[j];
          next[s] = null;
          captured.push(s);
        }
      }
    }

    const ownGrp = getGroupAndLiberties(next, sq, size);
    if (ownGrp.liberties === 0) return null; // Suicide forbidden

    const key = boardKey(next);
    if (koKey && key === koKey) return null; // Simple Ko forbidden
    if (superkoKeys && superkoKeys.has(key)) return null; // Positional superko forbidden

    return { board: next, captured, liberties: ownGrp.liberties, key };
  }

  function isLegalMove(game, sq, color = game.turn) {
    if (game.isOver || game.phase !== "playing") return false;
    const sk = Array.isArray(game.positionKeys) && game.positionKeys.length > 0 ? new Set(game.positionKeys) : null;
    return tryPlaceStone(game.board, sq, color, game.size, game.prevBoardKey, sk) !== null;
  }

  function getLegalMoves(game, color = game.turn) {
    if (game.isOver || game.phase !== "playing") return [];
    const moves = [];
    const total = game.size * game.size;
    const sk = Array.isArray(game.positionKeys) && game.positionKeys.length > 0 ? new Set(game.positionKeys) : null;
    for (let sq = 0; sq < total; sq += 1) {
      if (game.board[sq] === null && tryPlaceStone(game.board, sq, color, game.size, game.prevBoardKey, sk) !== null) {
        moves.push(sq);
      }
    }
    return moves;
  }

  function isLikelyOwnEye(board, sq, color, size) {
    if (board[sq] !== null) return false;
    const neigh = getNeighbors(sq, size);
    for (const n of neigh) {
      if (board[n] !== color) return false;
    }
    const { row, col } = sqToCoords(sq, size);
    const opp = opponent(color);
    let diagOpp = 0;
    let diagCount = 0;
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      diagCount += 1;
      if (board[coordsToSq(r, c, size)] === opp) diagOpp += 1;
    }
    const maxOpp = diagCount < 4 ? 0 : 1;
    return diagOpp <= maxOpp;
  }

  function computeAreaScore(board, size, komi = KOMI, deadSet = new Set()) {
    const clean = board.map((s, idx) => (deadSet.has(idx) ? null : s));
    const territory = Array(size * size).fill(null);
    let bStones = 0;
    let wStones = 0;
    let bTerr = 0;
    let wTerr = 0;

    for (let i = 0; i < clean.length; i += 1) {
      if (clean[i] === "b") bStones += 1;
      else if (clean[i] === "w") wStones += 1;
    }

    const visited = new Set();
    for (let sq = 0; sq < clean.length; sq += 1) {
      if (clean[sq] !== null || visited.has(sq)) continue;
      const stack = [sq];
      const region = [];
      visited.add(sq);
      let touchesB = false;
      let touchesW = false;

      while (stack.length > 0) {
        const cur = stack.pop();
        region.push(cur);
        for (const n of getNeighbors(cur, size)) {
          const v = clean[n];
          if (v === "b") touchesB = true;
          else if (v === "w") touchesW = true;
          else if (!visited.has(n)) {
            visited.add(n);
            stack.push(n);
          }
        }
      }

      if (touchesB && !touchesW) {
        bTerr += region.length;
        for (const rSq of region) territory[rSq] = "b";
      } else if (touchesW && !touchesB) {
        wTerr += region.length;
        for (const rSq of region) territory[rSq] = "w";
      }
    }

    const bTotal = bStones + bTerr;
    const wTotal = wStones + wTerr + komi;
    const diff = bTotal - wTotal;
    return {
      bStones,
      wStones,
      bTerr,
      wTerr,
      komi,
      bTotal,
      wTotal,
      diff,
      winner: diff > 0 ? "b" : diff < 0 ? "w" : null,
      territory,
    };
  }

  function pushUndo(game) {
    game.undoStack.push({
      board: game.board.slice(),
      turn: game.turn,
      captures: { b: game.captures.b, w: game.captures.w },
      consecutivePasses: game.consecutivePasses,
      prevBoardKey: game.prevBoardKey,
      positionKeysLen: Array.isArray(game.positionKeys) ? game.positionKeys.length : 0,
      lastMove: game.lastMove,
      phase: game.phase,
      deadStones: game.deadStones.slice(),
      score: game.score ? { ...game.score, territory: game.score.territory.slice() } : null,
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
      historyLen: game.history.length,
    });
  }

  function makeMove(game, sq, recordUndo = true) {
    if (game.isOver || game.phase !== "playing") return null;
    const curKey = boardKey(game.board);
    const sk = Array.isArray(game.positionKeys) && game.positionKeys.length > 0 ? new Set(game.positionKeys) : null;
    const res = tryPlaceStone(game.board, sq, game.turn, game.size, game.prevBoardKey, sk);
    if (!res) return null;

    if (recordUndo) pushUndo(game);
    const mover = game.turn;
    game.board = res.board;
    game.prevBoardKey = curKey;
    if (!Array.isArray(game.positionKeys)) game.positionKeys = [curKey];
    game.positionKeys.push(res.key);
    game.captures[mover] += res.captured.length;
    game.lastMove = sq;
    game.consecutivePasses = 0;
    const notation = sqToCoord(sq, game.size);
    game.history.push(notation);
    game.turn = opponent(mover);
    return { mover, sq, captured: res.captured, notation, pass: false };
  }

  function passTurn(game, recordUndo = true) {
    if (game.isOver || game.phase !== "playing") return null;
    if (recordUndo) pushUndo(game);
    const mover = game.turn;
    game.prevBoardKey = boardKey(game.board);
    game.lastMove = null;
    game.history.push("pass");
    game.consecutivePasses += 1;
    game.turn = opponent(mover);

    if (game.consecutivePasses >= 2) {
      game.phase = "scoring";
      game.deadStones = [];
      game.score = computeAreaScore(game.board, game.size, game.komi, new Set());
    }
    return { mover, pass: true, captured: [], notation: "pass" };
  }

  function toggleDeadGroup(game, sq) {
    if (game.phase !== "scoring" || game.board[sq] === null) return false;
    const grp = getGroupAndLiberties(game.board, sq, game.size);
    const deadSet = new Set(game.deadStones);
    const markingDead = !deadSet.has(sq);
    for (const s of grp.stones) {
      if (markingDead) deadSet.add(s);
      else deadSet.delete(s);
    }
    game.deadStones = Array.from(deadSet);
    game.score = computeAreaScore(game.board, game.size, game.komi, deadSet);
    return true;
  }

  function finalizeScoring(game) {
    if (game.phase !== "scoring") return false;
    const sc = computeAreaScore(game.board, game.size, game.komi, new Set(game.deadStones));
    game.score = sc;
    game.phase = "finished";
    game.isOver = true;
    game.winner = sc.winner;
    game.endReason = "score";
    return true;
  }

  function resumeFromScoring(game) {
    if (game.phase !== "scoring") return false;
    game.phase = "playing";
    game.consecutivePasses = 0;
    game.deadStones = [];
    game.score = null;
    return true;
  }

  function undoMove(game) {
    const prev = game.undoStack.pop();
    if (!prev) return false;
    game.board = prev.board;
    game.turn = prev.turn;
    game.captures = prev.captures;
    game.consecutivePasses = prev.consecutivePasses;
    game.prevBoardKey = prev.prevBoardKey;
    if (Array.isArray(game.positionKeys) && Number.isFinite(prev.positionKeysLen)) {
      game.positionKeys.length = Math.min(game.positionKeys.length, prev.positionKeysLen);
    }
    game.lastMove = prev.lastMove;
    game.phase = prev.phase;
    game.deadStones = prev.deadStones;
    game.score = prev.score;
    game.isOver = prev.isOver;
    game.winner = prev.winner;
    game.endReason = prev.endReason;
    game.history.length = prev.historyLen;
    return true;
  }

  // ---- Lightweight heuristic + Monte Carlo playout Go AI ----

  function heuristicMoveScore(board, sq, color, size, koKey, lastMove) {
    const res = tryPlaceStone(board, sq, color, size, koKey);
    if (!res) return -Infinity;
    if (isLikelyOwnEye(board, sq, color, size)) return -500;

    let score = 0;
    const opp = opponent(color);
    const { row, col } = sqToCoords(sq, size);
    const edgeDist = Math.min(row, col, size - 1 - row, size - 1 - col);

    // Captures are hugely valuable
    if (res.captured.length > 0) score += 80 + res.captured.length * 45;

    // Putting opponent in atari / saving own group from atari
    if (res.liberties === 1 && res.captured.length === 0) {
      score -= 65; // Avoid self-atari
    } else if (res.liberties === 2) {
      score += 4;
    }

    let friendlyAdj = 0;
    let enemyAdj = 0;
    for (const n of getNeighbors(sq, size)) {
      if (board[n] === color) {
        friendlyAdj += 1;
        const oldGrp = getGroupAndLiberties(board, n, size);
        if (oldGrp.liberties === 1 && res.liberties > 1) {
          score += 55 + oldGrp.stones.length * 18; // Save group from atari
        }
      } else if (board[n] === opp) {
        enemyAdj += 1;
        const afterGrp = getGroupAndLiberties(res.board, n, size);
        if (afterGrp.liberties === 1) {
          score += 24 + afterGrp.stones.length * 10; // Atari opponent
        }
      }
    }

    // Opening preference: 3rd/4th line and center
    if (edgeDist === 0) score -= 18;
    else if (edgeDist === 1) score -= 4;
    else if (edgeDist === 2 || edgeDist === 3) score += 12;
    else score += 8;

    // Local response bonus
    if (lastMove !== null && lastMove >= 0) {
      const lr = Math.floor(lastMove / size);
      const lc = lastMove % size;
      const dist = Math.abs(row - lr) + Math.abs(col - lc);
      if (dist <= 2) score += 10;
      else if (dist === 3) score += 5;
    }

    // Mild connect/fight preference
    if (friendlyAdj === 1 && enemyAdj >= 1) score += 8;
    if (friendlyAdj >= 3) score -= 6;
    if (friendlyAdj === 0 && enemyAdj === 0) {
      // Avoid crowding near existing stones on empty areas
      const center = (size - 1) / 2;
      const dCenter = Math.abs(row - center) + Math.abs(col - center);
      score += Math.max(0, 6 - dCenter * 0.5);
    }

    return score + Math.random() * 1.5;
  }

  function runPlayout(startBoard, startColor, size, koKey, komi, perspective) {
    let b = startBoard.slice();
    let color = startColor;
    let prevKey = koKey;
    let passes = 0;
    const maxSteps = size === 9 ? 46 : 40;
    const total = size * size;

    for (let step = 0; step < maxSteps; step += 1) {
      let chosen = -1;
      // Try a handful of random legal non-eye moves
      for (let attempt = 0; attempt < 18; attempt += 1) {
        const sq = Math.floor(Math.random() * total);
        if (b[sq] !== null) continue;
        if (isLikelyOwnEye(b, sq, color, size)) continue;
        const res = tryPlaceStone(b, sq, color, size, prevKey);
        if (!res) continue;
        if (res.liberties === 1 && res.captured.length === 0 && attempt < 10) continue;
        prevKey = boardKey(b);
        b = res.board;
        chosen = sq;
        passes = 0;
        break;
      }
      if (chosen < 0) {
        passes += 1;
        prevKey = boardKey(b);
        if (passes >= 2) break;
      }
      color = opponent(color);
    }

    const sc = computeAreaScore(b, size, komi, new Set());
    return sc.winner === perspective ? 1 : 0;
  }

  function chooseAiMove(game, difficulty = "4") {
    const legal = getLegalMoves(game);
    const nonEye = legal.filter((sq) => !isLikelyOwnEye(game.board, sq, game.turn, game.size));
    if (nonEye.length === 0) return null; // Pass

    // If opponent just passed and AI is comfortably ahead, pass to finish scoring.
    if (game.consecutivePasses >= 1) {
      const sc = computeAreaScore(game.board, game.size, game.komi, new Set());
      const myDiff = game.turn === "b" ? sc.diff : -sc.diff;
      if (myDiff >= 0.5 || game.history.length >= game.size * game.size * 0.85) {
        return null;
      }
    }

    const key = String(difficulty || "4");
    const cfg = AI_LEVELS[key] || AI_LEVELS["4"];
    if (cfg.randomRate > 0 && Math.random() < cfg.randomRate) {
      return nonEye[Math.floor(Math.random() * nonEye.length)];
    }

    const scored = nonEye.map((sq) => ({
      sq,
      h: heuristicMoveScore(game.board, sq, game.turn, game.size, game.prevBoardKey, game.lastMove),
    }));
    scored.sort((a, b) => b.h - a.h);

    if (cfg.playouts <= 0) {
      return scored[0].sq;
    }

    const candidates = scored.slice(0, Math.min(cfg.candidates, scored.length));
    const perCand = Math.max(2, Math.floor(cfg.playouts / candidates.length));
    const curKey = boardKey(game.board);
    const sk = Array.isArray(game.positionKeys) && game.positionKeys.length > 0 ? new Set(game.positionKeys) : null;
    const budgetMs = key === "8" ? 450 : key === "7" ? 350 : 250;
    const deadline = Date.now() + budgetMs;
    let bestSq = candidates[0].sq;
    let bestVal = -Infinity;

    for (let i = 0; i < candidates.length; i += 1) {
      if (i > 0 && Date.now() >= deadline) break;
      const cand = candidates[i];
      const res = tryPlaceStone(game.board, cand.sq, game.turn, game.size, game.prevBoardKey, sk);
      if (!res) continue;
      let wins = 0;
      let played = 0;
      for (let p = 0; p < perCand; p += 1) {
        if (p > 0 && Date.now() >= deadline) break;
        wins += runPlayout(res.board, opponent(game.turn), game.size, curKey, game.komi, game.turn);
        played += 1;
      }
      if (played === 0) continue;
      const winRate = wins / played;
      const combined = winRate * 100 + cand.h * 0.45;
      if (combined > bestVal) {
        bestVal = combined;
        bestSq = cand.sq;
      }
    }

    return bestSq;
  }

  function cloneUndoEntry(u, expectedLen) {
    if (!u || !Array.isArray(u.board) || u.board.length !== expectedLen) return null;
    return {
      board: u.board.slice(),
      turn: u.turn === "w" ? "w" : "b",
      captures: {
        b: Number.isFinite(u.captures?.b) ? u.captures.b : 0,
        w: Number.isFinite(u.captures?.w) ? u.captures.w : 0,
      },
      consecutivePasses: Number.isFinite(u.consecutivePasses) ? u.consecutivePasses : 0,
      prevBoardKey: typeof u.prevBoardKey === "string" ? u.prevBoardKey : null,
      positionKeysLen: Number.isFinite(u.positionKeysLen) && u.positionKeysLen >= 0 ? u.positionKeysLen : 0,
      lastMove: Number.isInteger(u.lastMove) ? u.lastMove : null,
      phase: u.phase === "scoring" || u.phase === "finished" ? u.phase : "playing",
      deadStones: Array.isArray(u.deadStones) ? u.deadStones.slice() : [],
      score: u.score && Array.isArray(u.score.territory) ? { ...u.score, territory: u.score.territory.slice() } : null,
      isOver: Boolean(u.isOver),
      winner: u.winner || null,
      endReason: u.endReason || null,
      historyLen: Number.isFinite(u.historyLen) && u.historyLen >= 0 ? u.historyLen : 0,
    };
  }

  function serializeGame(game) {
    const expectedLen = game.size * game.size;
    return {
      size: game.size,
      komi: game.komi,
      board: game.board.slice(),
      turn: game.turn,
      captures: { b: game.captures.b, w: game.captures.w },
      history: game.history.slice(),
      undoStack: Array.isArray(game.undoStack) ? game.undoStack.slice(-30).map((u) => cloneUndoEntry(u, expectedLen)).filter(Boolean) : [],
      consecutivePasses: game.consecutivePasses,
      prevBoardKey: game.prevBoardKey,
      positionKeys: Array.isArray(game.positionKeys) ? game.positionKeys.slice(-200) : [],
      lastMove: game.lastMove,
      phase: game.phase,
      deadStones: game.deadStones.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function restoreGame(raw) {
    const size = raw && raw.size === 13 ? 13 : 9;
    const expectedLen = size * size;
    if (!raw || !Array.isArray(raw.board) || raw.board.length !== expectedLen) {
      return createGame(size);
    }
    const g = createGame(size);
    g.board = raw.board.slice();
    g.turn = raw.turn === "w" ? "w" : "b";
    g.captures = {
      b: Number.isFinite(raw.captures?.b) ? raw.captures.b : 0,
      w: Number.isFinite(raw.captures?.w) ? raw.captures.w : 0,
    };
    g.history = Array.isArray(raw.history) ? raw.history.slice() : [];
    g.undoStack = Array.isArray(raw.undoStack) ? raw.undoStack.slice(-30).map((u) => cloneUndoEntry(u, expectedLen)).filter(Boolean) : [];
    g.consecutivePasses = Number.isFinite(raw.consecutivePasses) ? raw.consecutivePasses : 0;
    g.prevBoardKey = typeof raw.prevBoardKey === "string" ? raw.prevBoardKey : null;
    g.positionKeys = Array.isArray(raw.positionKeys) && raw.positionKeys.length > 0
      ? raw.positionKeys.filter((k) => typeof k === "string")
      : [boardKey(g.board)];
    g.lastMove = Number.isInteger(raw.lastMove) ? raw.lastMove : null;
    g.phase = raw.phase === "scoring" || raw.phase === "finished" ? raw.phase : "playing";
    g.deadStones = Array.isArray(raw.deadStones) ? raw.deadStones.slice() : [];
    if (g.phase === "scoring" || g.phase === "finished") {
      g.score = computeAreaScore(g.board, g.size, g.komi, new Set(g.deadStones));
    }
    g.isOver = Boolean(raw.isOver);
    g.winner = raw.winner || null;
    g.endReason = raw.endReason || null;
    return g;
  }

  const api = {
    COLS,
    KOMI,
    HOSHI,
    AI_LEVELS,
    opponent,
    sqToCoords,
    coordsToSq,
    sqToCoord,
    parseCoord,
    getNeighbors,
    getGroupAndLiberties,
    createGame,
    cloneGame,
    isLegalMove,
    getLegalMoves,
    computeAreaScore,
    makeMove,
    passTurn,
    toggleDeadGroup,
    finalizeScoring,
    resumeFromScoring,
    undoMove,
    chooseAiMove,
    serializeGame,
    restoreGame,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.GoEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
