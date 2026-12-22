(function (root) {
  "use strict";

  const SIZE = 9;
  const RANKS = "abcdefghi";
  const HAND_ORDER = ["R", "B", "G", "S", "N", "L", "P"];
  const PROMOTABLE = new Set(["P", "L", "N", "S", "B", "R"]);

  const KANJI = {
    K: "玉",
    R: "飛",
    B: "角",
    G: "金",
    S: "銀",
    N: "桂",
    L: "香",
    P: "歩",
    "+R": "龍",
    "+B": "馬",
    "+S": "全",
    "+N": "圭",
    "+L": "杏",
    "+P": "と",
  };

  const PIECE_NAMES = {
    K: "King",
    R: "Rook",
    B: "Bishop",
    G: "Gold",
    S: "Silver",
    N: "Knight",
    L: "Lance",
    P: "Pawn",
    "+R": "Dragon",
    "+B": "Horse",
    "+S": "Promoted Silver",
    "+N": "Promoted Knight",
    "+L": "Promoted Lance",
    "+P": "Tokin",
  };

  const PIECE_VALUES = {
    P: 100,
    L: 310,
    N: 340,
    S: 500,
    G: 570,
    B: 820,
    R: 980,
    K: 20000,
    "+P": 540,
    "+L": 530,
    "+N": 540,
    "+S": 560,
    "+B": 1060,
    "+R": 1240,
  };

  const HAND_VALUES = {
    P: 115,
    L: 340,
    N: 380,
    S: 540,
    G: 610,
    B: 880,
    R: 1060,
  };

  const START_SFEN = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";

  const AI_LEVELS = {
    "1": { depth: 1, randomRate: 0.72, topPool: 8, label: "Novice" },
    "2": { depth: 1, randomRate: 0.35, topPool: 4, label: "Beginner" },
    "3": { depth: 2, randomRate: 0.18, topPool: 3, label: "Casual" },
    "4": { depth: 2, randomRate: 0.06, topPool: 2, label: "Club" },
    "5": { depth: 2, randomRate: 0, topPool: 1, label: "Intermediate" },
    "6": { depth: 3, randomRate: 0, topPool: 2, label: "Strong" },
    "7": { depth: 3, randomRate: 0, topPool: 1, label: "Master" },
    "8": { depth: 3, randomRate: 0, topPool: 1, maxDrops: 24, label: "Grandmaster" },
  };

  function opponent(color) {
    return color === "b" ? "w" : "b";
  }

  function sqToCoords(sq) {
    return { row: Math.floor(sq / SIZE), col: sq % SIZE };
  }

  function coordsToSq(row, col) {
    return row * SIZE + col;
  }

  function inBounds(r, c) {
    return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  }

  function sqToUsi(sq) {
    const { row, col } = sqToCoords(sq);
    const file = SIZE - col; // col 0 -> 9, col 8 -> 1
    return `${file}${RANKS[row]}`;
  }

  function usiToSq(str) {
    if (!str || str.length !== 2) return null;
    const file = Number(str[0]);
    const rankIdx = RANKS.indexOf(str[1]);
    if (!Number.isInteger(file) || file < 1 || file > 9 || rankIdx < 0) return null;
    return coordsToSq(rankIdx, SIZE - file);
  }

  function pieceKey(piece) {
    return piece.promoted ? `+${piece.type}` : piece.type;
  }

  function pieceKanji(piece) {
    return KANJI[pieceKey(piece)] || piece.type;
  }

  function pieceName(piece) {
    return PIECE_NAMES[pieceKey(piece)] || piece.type;
  }

  function inPromoZone(color, row) {
    return color === "b" ? row <= 2 : row >= 6;
  }

  function isMustPromote(color, type, row) {
    if (type === "P" || type === "L") {
      return color === "b" ? row === 0 : row === 8;
    }
    if (type === "N") {
      return color === "b" ? row <= 1 : row >= 7;
    }
    return false;
  }

  function createGameFromSfen(sfen = START_SFEN) {
    const parts = String(sfen || START_SFEN).trim().split(/\s+/);
    const rowsStr = (parts[0] || "").split("/");
    const board = Array(81).fill(null);

    for (let r = 0; r < SIZE && r < rowsStr.length; r += 1) {
      let c = 0;
      const line = rowsStr[r];
      for (let i = 0; i < line.length && c < SIZE; i += 1) {
        const ch = line[i];
        if (ch >= "1" && ch <= "9") {
          c += Number(ch);
        } else if (ch === "+" && i + 1 < line.length) {
          i += 1;
          const p = line[i];
          const isBlack = p === p.toUpperCase();
          board[coordsToSq(r, c)] = { color: isBlack ? "b" : "w", type: p.toUpperCase(), promoted: true };
          c += 1;
        } else {
          const isBlack = ch === ch.toUpperCase();
          board[coordsToSq(r, c)] = { color: isBlack ? "b" : "w", type: ch.toUpperCase(), promoted: false };
          c += 1;
        }
      }
    }

    const hands = { b: [], w: [] };
    const handStr = parts[2] || "-";
    if (handStr !== "-") {
      let count = 0;
      for (let i = 0; i < handStr.length; i += 1) {
        const ch = handStr[i];
        if (ch >= "0" && ch <= "9") {
          count = count * 10 + Number(ch);
        } else {
          const n = count || 1;
          count = 0;
          const color = ch === ch.toUpperCase() ? "b" : "w";
          const type = ch.toUpperCase();
          for (let k = 0; k < n; k += 1) hands[color].push(type);
        }
      }
    }

    const turn = parts[1] === "w" ? "w" : "b";
    const moveNumber = Number.isFinite(Number(parts[3])) && Number(parts[3]) > 0 ? Number(parts[3]) : 1;

    const game = {
      board,
      hands,
      turn,
      moveNumber,
      history: [],
      undoStack: [],
      positionCounts: Object.create(null),
      lastMoveSquares: [],
      inCheck: false,
      isOver: false,
      winner: null,
      endReason: null,
    };
    game.inCheck = isInCheck(game.board, game.turn);
    game.positionCounts[repetitionKey(game)] = 1;
    return game;
  }

  function repetitionKey(game) {
    const sfen = gameToSfen(game);
    const sp = sfen.lastIndexOf(" ");
    return sp > 0 ? sfen.slice(0, sp) : sfen;
  }

  function createGame() {
    return createGameFromSfen(START_SFEN);
  }

  function cloneGame(game) {
    const posCounts = Object.create(null);
    if (game.positionCounts) {
      for (const [k, v] of Object.entries(game.positionCounts)) {
        posCounts[k] = v;
      }
    }
    return {
      board: game.board.map((p) => (p ? { ...p } : null)),
      hands: { b: game.hands.b.slice(), w: game.hands.w.slice() },
      turn: game.turn,
      moveNumber: game.moveNumber,
      history: game.history.slice(),
      undoStack: [],
      positionCounts: posCounts,
      lastMoveSquares: game.lastMoveSquares.slice(),
      inCheck: game.inCheck,
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function sortHand(hand) {
    hand.sort((a, b) => HAND_ORDER.indexOf(a) - HAND_ORDER.indexOf(b));
  }

  function gameToSfen(game) {
    const rows = [];
    for (let r = 0; r < SIZE; r += 1) {
      let empty = 0;
      let line = "";
      for (let c = 0; c < SIZE; c += 1) {
        const p = game.board[coordsToSq(r, c)];
        if (!p) {
          empty += 1;
        } else {
          if (empty > 0) {
            line += String(empty);
            empty = 0;
          }
          const ch = p.color === "b" ? p.type : p.type.toLowerCase();
          line += p.promoted ? `+${ch}` : ch;
        }
      }
      if (empty > 0) line += String(empty);
      rows.push(line);
    }

    const handCounts = (arr, upper) => {
      let out = "";
      for (const t of HAND_ORDER) {
        const n = arr.filter((x) => x === t).length;
        if (n > 0) {
          out += (n > 1 ? String(n) : "") + (upper ? t : t.toLowerCase());
        }
      }
      return out;
    };
    const h = handCounts(game.hands.b, true) + handCounts(game.hands.w, false);
    return `${rows.join("/")} ${game.turn} ${h || "-"} ${game.moveNumber}`;
  }

  function getPieceTargets(board, sq, piece) {
    const { row, col } = sqToCoords(sq);
    const dir = piece.color === "b" ? -1 : 1;
    const key = pieceKey(piece);
    const targets = [];

    const pushStep = (r, c) => {
      if (!inBounds(r, c)) return;
      const to = coordsToSq(r, c);
      const occ = board[to];
      if (!occ || occ.color !== piece.color) targets.push(to);
    };

    const pushRay = (dr, dc) => {
      let r = row + dr;
      let c = col + dc;
      while (inBounds(r, c)) {
        const to = coordsToSq(r, c);
        const occ = board[to];
        if (!occ) {
          targets.push(to);
        } else {
          if (occ.color !== piece.color) targets.push(to);
          break;
        }
        r += dr;
        c += dc;
      }
    };

    if (key === "P") {
      pushStep(row + dir, col);
    } else if (key === "L") {
      pushRay(dir, 0);
    } else if (key === "N") {
      pushStep(row + dir * 2, col - 1);
      pushStep(row + dir * 2, col + 1);
    } else if (key === "S") {
      pushStep(row + dir, col - 1);
      pushStep(row + dir, col);
      pushStep(row + dir, col + 1);
      pushStep(row - dir, col - 1);
      pushStep(row - dir, col + 1);
    } else if (key === "G" || key === "+P" || key === "+L" || key === "+N" || key === "+S") {
      pushStep(row + dir, col - 1);
      pushStep(row + dir, col);
      pushStep(row + dir, col + 1);
      pushStep(row, col - 1);
      pushStep(row, col + 1);
      pushStep(row - dir, col);
    } else if (key === "K") {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr !== 0 || dc !== 0) pushStep(row + dr, col + dc);
        }
      }
    } else if (key === "B") {
      pushRay(-1, -1); pushRay(-1, 1); pushRay(1, -1); pushRay(1, 1);
    } else if (key === "+B") {
      pushRay(-1, -1); pushRay(-1, 1); pushRay(1, -1); pushRay(1, 1);
      pushStep(row - 1, col); pushStep(row + 1, col);
      pushStep(row, col - 1); pushStep(row, col + 1);
    } else if (key === "R") {
      pushRay(-1, 0); pushRay(1, 0); pushRay(0, -1); pushRay(0, 1);
    } else if (key === "+R") {
      pushRay(-1, 0); pushRay(1, 0); pushRay(0, -1); pushRay(0, 1);
      pushStep(row - 1, col - 1); pushStep(row - 1, col + 1);
      pushStep(row + 1, col - 1); pushStep(row + 1, col + 1);
    }

    return targets;
  }

  function findKing(board, color) {
    for (let sq = 0; sq < 81; sq += 1) {
      const p = board[sq];
      if (p && p.color === color && p.type === "K") return sq;
    }
    return -1;
  }

  function isSquareAttacked(board, targetSq, byColor) {
    for (let sq = 0; sq < 81; sq += 1) {
      const p = board[sq];
      if (!p || p.color !== byColor) continue;
      const targets = getPieceTargets(board, sq, p);
      if (targets.includes(targetSq)) return true;
    }
    return false;
  }

  function isInCheck(board, color) {
    const kSq = findKing(board, color);
    if (kSq < 0) return false;
    return isSquareAttacked(board, kSq, opponent(color));
  }

  function moveToUsi(move) {
    if (move.kind === "drop") {
      return `${move.pieceType}*${sqToUsi(move.to)}`;
    }
    return `${sqToUsi(move.from)}${sqToUsi(move.to)}${move.promote ? "+" : ""}`;
  }

  function applyMoveRaw(board, hands, color, move) {
    if (move.kind === "drop") {
      const idx = hands[color].indexOf(move.pieceType);
      if (idx >= 0) hands[color].splice(idx, 1);
      board[move.to] = { color, type: move.pieceType, promoted: false };
      return null;
    }
    const piece = board[move.from];
    const captured = board[move.to];
    board[move.to] = {
      color: piece.color,
      type: piece.type,
      promoted: piece.promoted || Boolean(move.promote),
    };
    board[move.from] = null;
    if (captured && captured.type !== "K") {
      hands[color].push(captured.type);
      sortHand(hands[color]);
    }
    return captured;
  }

  function undoMoveRaw(board, hands, color, move, captured) {
    if (move.kind === "drop") {
      board[move.to] = null;
      hands[color].push(move.pieceType);
      sortHand(hands[color]);
      return;
    }
    const moved = board[move.to];
    board[move.from] = {
      color: moved.color,
      type: moved.type,
      promoted: move.promote ? false : moved.promoted,
    };
    board[move.to] = captured || null;
    if (captured && captured.type !== "K") {
      const idx = hands[color].indexOf(captured.type);
      if (idx >= 0) hands[color].splice(idx, 1);
    }
  }

  function hasUnpromotedPawnOnFile(board, color, col) {
    for (let r = 0; r < SIZE; r += 1) {
      const p = board[coordsToSq(r, col)];
      if (p && p.color === color && p.type === "P" && !p.promoted) return true;
    }
    return false;
  }

  function getLegalMovesForState(board, hands, color, checkUchifuzume = true) {
    const moves = [];

    // Board moves
    for (let sq = 0; sq < 81; sq += 1) {
      const piece = board[sq];
      if (!piece || piece.color !== color) continue;
      const fromRow = Math.floor(sq / SIZE);
      const targets = getPieceTargets(board, sq, piece);

      for (let i = 0; i < targets.length; i += 1) {
        const to = targets[i];
        const toRow = Math.floor(to / SIZE);
        const canPromo =
          !piece.promoted &&
          PROMOTABLE.has(piece.type) &&
          (inPromoZone(color, fromRow) || inPromoZone(color, toRow));
        const mustPromo = canPromo && isMustPromote(color, piece.type, toRow);

        const options = mustPromo ? [true] : canPromo ? [false, true] : [false];
        for (const promote of options) {
          const move = {
            kind: "move",
            from: sq,
            to,
            pieceType: piece.type,
            promote,
            captured: board[to] ? { ...board[to] } : null,
          };
          const cap = applyMoveRaw(board, hands, color, move);
          const safe = !isInCheck(board, color);
          undoMoveRaw(board, hands, color, move, cap);
          if (safe) moves.push(move);
        }
      }
    }

    // Drop moves (unique piece types in hand)
    const uniqueHand = Array.from(new Set(hands[color]));
    for (const type of uniqueHand) {
      for (let sq = 0; sq < 81; sq += 1) {
        if (board[sq] !== null) continue;
        const { row, col } = sqToCoords(sq);
        if (isMustPromote(color, type, row)) continue; // Dead-end drop forbidden
        if (type === "P" && hasUnpromotedPawnOnFile(board, color, col)) continue; // Nifu

        const move = { kind: "drop", from: null, to: sq, pieceType: type, promote: false, captured: null };
        const cap = applyMoveRaw(board, hands, color, move);
        const safe = !isInCheck(board, color);
        let illegalDropMate = false;
        if (safe && type === "P" && checkUchifuzume) {
          const opp = opponent(color);
          if (isInCheck(board, opp)) {
            const oppReplies = getLegalMovesForState(board, hands, opp, false);
            if (oppReplies.length === 0) illegalDropMate = true;
          }
        }
        undoMoveRaw(board, hands, color, move, cap);
        if (safe && !illegalDropMate) moves.push(move);
      }
    }

    return moves;
  }

  function getLegalMoves(game, color = game.turn) {
    if (game.isOver) return [];
    return getLegalMovesForState(game.board, game.hands, color, true);
  }

  function parseUsiMove(game, usiRaw) {
    const clean = String(usiRaw || "").trim();
    const legal = getLegalMoves(game);
    return legal.find((m) => moveToUsi(m) === clean) || null;
  }

  function makeMove(game, move, recordUndo = true) {
    if (game.isOver || !move) return null;
    const mover = game.turn;
    const usi = moveToUsi(move);

    if (recordUndo) {
      const prevRepKey = repetitionKey(game);
      game.undoStack.push({
        board: game.board.map((p) => (p ? { ...p } : null)),
        hands: { b: game.hands.b.slice(), w: game.hands.w.slice() },
        turn: game.turn,
        moveNumber: game.moveNumber,
        lastMoveSquares: game.lastMoveSquares.slice(),
        inCheck: game.inCheck,
        isOver: game.isOver,
        winner: game.winner,
        endReason: game.endReason,
        historyLen: game.history.length,
        prevRepKey,
      });
    }

    applyMoveRaw(game.board, game.hands, mover, move);
    game.history.push(usi);
    game.lastMoveSquares = move.kind === "drop" ? [move.to] : [move.from, move.to];
    game.turn = opponent(mover);
    game.moveNumber += 1;
    game.inCheck = isInCheck(game.board, game.turn);

    if (!game.positionCounts) game.positionCounts = Object.create(null);
    const repKey = repetitionKey(game);
    const repCount = (game.positionCounts[repKey] || 0) + 1;
    game.positionCounts[repKey] = repCount;

    const oppLegal = getLegalMovesForState(game.board, game.hands, game.turn, true);
    if (oppLegal.length === 0) {
      game.isOver = true;
      game.winner = mover;
      game.endReason = game.inCheck ? "checkmate" : "stalemate";
    } else if (repCount >= 4) {
      // Sennichite (4-fold repetition) is a draw.
      game.isOver = true;
      game.winner = null;
      game.endReason = "repetition";
    }

    return { mover, usi, move };
  }

  function undoMove(game) {
    const prev = game.undoStack.pop();
    if (!prev) return false;
    if (game.positionCounts) {
      const curKey = repetitionKey(game);
      if (game.positionCounts[curKey] > 1) game.positionCounts[curKey] -= 1;
      else delete game.positionCounts[curKey];
    }
    game.board = prev.board;
    game.hands = prev.hands;
    game.turn = prev.turn;
    game.moveNumber = prev.moveNumber;
    game.lastMoveSquares = prev.lastMoveSquares;
    game.inCheck = prev.inCheck;
    game.isOver = prev.isOver;
    game.winner = prev.winner;
    game.endReason = prev.endReason;
    game.history.length = prev.historyLen;
    return true;
  }

  function evaluateState(board, hands, color) {
    const opp = opponent(color);
    let score = 0;

    for (let sq = 0; sq < 81; sq += 1) {
      const p = board[sq];
      if (!p) continue;
      const base = PIECE_VALUES[pieceKey(p)] || 100;
      const { row } = sqToCoords(sq);
      const adv = p.color === "b" ? (8 - row) : row;
      const bonus = p.type === "K" ? (adv <= 2 ? 12 : 0) : adv * (p.type === "P" ? 8 : 4);
      if (p.color === color) score += base + bonus;
      else score -= base + bonus;
    }

    for (const t of hands[color]) score += HAND_VALUES[t] || 100;
    for (const t of hands[opp]) score -= HAND_VALUES[t] || 100;

    return score;
  }

  function scoreMoveHeuristic(move) {
    let s = 0;
    if (move.captured) {
      s += (PIECE_VALUES[pieceKey(move.captured)] || 100) * 10 - (PIECE_VALUES[move.pieceType] || 100);
    }
    if (move.promote) s += 350;
    if (move.kind === "drop") s += 40;
    return s;
  }

  function limitSearchMoves(moves, maxMoves) {
    if (moves.length <= maxMoves) return moves;
    return moves.slice(0, maxMoves);
  }

  function rawPosKey(board, hands, color) {
    let s = color;
    for (let i = 0; i < 81; i += 1) {
      const p = board[i];
      if (!p) s += ".";
      else s += (p.promoted ? "+" : "") + (p.color === "b" ? p.type : p.type.toLowerCase());
    }
    s += "|" + hands.b.join("") + "|" + hands.w.join("");
    return s;
  }

  function negamax(board, hands, color, depth, alpha, beta, maxBranch, tt, ctx) {
    if (ctx && (ctx.nodes++ & 31) === 0 && Date.now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
    if (depth <= 0) {
      return evaluateState(board, hands, color);
    }

    const key = tt ? rawPosKey(board, hands, color) : null;
    if (tt) {
      const cached = tt.get(key);
      if (cached && cached.depth >= depth) {
        if (cached.flag === 0) return cached.score;
        if (cached.flag === -1 && cached.score <= alpha) return cached.score;
        if (cached.flag === 1 && cached.score >= beta) return cached.score;
      }
    }

    const legal = getLegalMovesForState(board, hands, color, true);
    if (legal.length === 0) {
      return -50000 - depth * 100;
    }

    legal.sort((a, b) => scoreMoveHeuristic(b) - scoreMoveHeuristic(a));
    const ordered = depth >= 2 ? limitSearchMoves(legal, maxBranch) : legal;
    const origAlpha = alpha;
    let best = -Infinity;

    for (let i = 0; i < ordered.length; i += 1) {
      const m = ordered[i];
      const cap = applyMoveRaw(board, hands, color, m);
      const val = -negamax(board, hands, opponent(color), depth - 1, -beta, -alpha, Math.max(18, maxBranch - 8), tt, ctx);
      undoMoveRaw(board, hands, color, m, cap);
      if (ctx && ctx.aborted) return 0;

      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (tt && tt.size < 60000) {
      const flag = best <= origAlpha ? -1 : best >= beta ? 1 : 0;
      tt.set(key, { depth, score: best, flag });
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

    legal.sort((a, b) => scoreMoveHeuristic(b) - scoreMoveHeuristic(a));
    const branchCap = key === "8" ? 50 : key === "7" ? 38 : 30;
    const maxDrops = cfg.maxDrops || 0;
    let filtered = legal;
    if (maxDrops > 0) {
      let dropCount = 0;
      filtered = legal.filter((m) => {
        if (m.kind !== "drop") return true;
        dropCount += 1;
        return dropCount <= maxDrops;
      });
    }
    const candidates = limitSearchMoves(filtered, Math.min(filtered.length, branchCap + 10));

    const board = game.board.map((p) => (p ? { ...p } : null));
    const hands = { b: game.hands.b.slice(), w: game.hands.w.slice() };
    const budgetMs = key === "8" ? 450 : key === "7" ? 350 : 250;
    const ctx = { deadline: Date.now() + budgetMs, aborted: false, nodes: 0 };
    const tt = new Map();

    let bestPool = candidates.slice(0, Math.min(cfg.topPool, candidates.length));
    const startDepth = cfg.depth > 2 ? 2 : cfg.depth;

    for (let depth = startDepth; depth <= cfg.depth; depth += 1) {
      ctx.aborted = false;
      const scored = [];
      for (let i = 0; i < candidates.length; i += 1) {
        const m = candidates[i];
        const cap = applyMoveRaw(board, hands, game.turn, m);
        const score = -negamax(board, hands, opponent(game.turn), depth - 1, -Infinity, Infinity, branchCap, tt, ctx);
        undoMoveRaw(board, hands, game.turn, m, cap);
        if (ctx.aborted) break;
        scored.push({ move: m, score });
      }
      if (ctx.aborted || scored.length === 0) break;
      scored.sort((a, b) => b.score - a.score);
      bestPool = scored.slice(0, Math.min(cfg.topPool, scored.length)).map((x) => x.move);
      if (Date.now() >= ctx.deadline) break;
    }

    return bestPool[Math.floor(Math.random() * bestPool.length)] || candidates[0];
  }

  function snapshotBoard(board) {
    return board.map((p) => {
      if (!p) return null;
      const base = p.promoted ? `+${p.type}` : p.type;
      return p.color === "b" ? base : base.toLowerCase();
    });
  }

  function cloneUndoEntry(u) {
    if (!u || !Array.isArray(u.board) || u.board.length !== 81) return null;
    return {
      board: u.board.map((p) => (p ? { color: p.color === "w" ? "w" : "b", type: String(p.type), promoted: Boolean(p.promoted) } : null)),
      hands: {
        b: Array.isArray(u.hands?.b) ? u.hands.b.slice() : [],
        w: Array.isArray(u.hands?.w) ? u.hands.w.slice() : [],
      },
      turn: u.turn === "w" ? "w" : "b",
      moveNumber: Number.isFinite(u.moveNumber) && u.moveNumber > 0 ? u.moveNumber : 1,
      lastMoveSquares: Array.isArray(u.lastMoveSquares) ? u.lastMoveSquares.slice() : [],
      inCheck: Boolean(u.inCheck),
      isOver: Boolean(u.isOver),
      winner: u.winner || null,
      endReason: u.endReason || null,
      historyLen: Number.isFinite(u.historyLen) && u.historyLen >= 0 ? u.historyLen : 0,
    };
  }

  function serializeGame(game) {
    const posCounts = {};
    if (game.positionCounts) {
      for (const [k, v] of Object.entries(game.positionCounts)) {
        if (Number.isFinite(v) && v > 0) posCounts[k] = v;
      }
    }
    return {
      sfen: gameToSfen(game),
      history: game.history.slice(),
      undoStack: Array.isArray(game.undoStack) ? game.undoStack.slice(-30).map(cloneUndoEntry).filter(Boolean) : [],
      positionCounts: posCounts,
      lastMoveSquares: game.lastMoveSquares.slice(),
      isOver: game.isOver,
      winner: game.winner,
      endReason: game.endReason,
    };
  }

  function restoreGame(raw) {
    if (!raw || !raw.sfen) return createGame();
    const g = createGameFromSfen(raw.sfen);
    g.history = Array.isArray(raw.history) ? raw.history.slice() : [];
    g.undoStack = Array.isArray(raw.undoStack) ? raw.undoStack.slice(-30).map(cloneUndoEntry).filter(Boolean) : [];
    g.positionCounts = Object.create(null);
    if (raw.positionCounts && typeof raw.positionCounts === "object") {
      for (const [k, v] of Object.entries(raw.positionCounts)) {
        if (Number.isFinite(v) && v > 0) g.positionCounts[k] = v;
      }
    } else {
      g.positionCounts[repetitionKey(g)] = 1;
    }
    g.lastMoveSquares = Array.isArray(raw.lastMoveSquares) ? raw.lastMoveSquares.slice() : [];
    g.isOver = Boolean(raw.isOver);
    g.winner = raw.winner || null;
    g.endReason = raw.endReason || null;
    return g;
  }

  const api = {
    SIZE,
    RANKS,
    HAND_ORDER,
    KANJI,
    PIECE_NAMES,
    START_SFEN,
    AI_LEVELS,
    opponent,
    sqToCoords,
    coordsToSq,
    sqToUsi,
    usiToSq,
    pieceKey,
    pieceKanji,
    pieceName,
    inPromoZone,
    isMustPromote,
    createGame,
    createGameFromSfen,
    cloneGame,
    gameToSfen,
    getLegalMoves,
    isInCheck,
    moveToUsi,
    parseUsiMove,
    makeMove,
    undoMove,
    chooseAiMove,
    snapshotBoard,
    serializeGame,
    restoreGame,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.ShogiEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
