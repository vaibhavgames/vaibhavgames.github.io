(function (root) {
  "use strict";

  const VARIANTS = {
    english: {
      id: "english",
      label: "English (8×8)",
      size: 8,
      rowsPerSide: 3,
      firstTurn: "b",
      flyingKing: false,
      manBackwardCapture: false,
      majorityCapture: false,
      crownStopsJump: true,
      noProgressLimit: 80,
    },
    international: {
      id: "international",
      label: "International (10×10)",
      size: 10,
      rowsPerSide: 4,
      firstTurn: "w",
      flyingKing: true,
      manBackwardCapture: true,
      majorityCapture: true,
      crownStopsJump: false,
      noProgressLimit: 50,
    },
  };

  const ALL_DIRS = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  function getVariantConfig(variantId) {
    return VARIANTS[variantId] || VARIANTS.english;
  }

  function opponent(color) {
    return color === "w" ? "b" : "w";
  }

  function isDarkSquare(row, col) {
    return (row + col) % 2 === 1;
  }

  function squareToCoords(sq, size) {
    return { row: Math.floor(sq / size), col: sq % size };
  }

  function coordsToSquare(row, col, size) {
    return row * size + col;
  }

  function inBounds(row, col, size) {
    return row >= 0 && row < size && col >= 0 && col < size;
  }

  function squareNumber(sq) {
    return Math.floor(sq / 2) + 1;
  }

  function forwardDelta(color, variantId) {
    // In English 8x8, Black ("b") starts at the bottom moving up (-1), White ("w") at top moving down (+1).
    // In International 10x10, White ("w") starts at the bottom moving up (-1), Black ("b") at top moving down (+1).
    const firstTurn = getVariantConfig(variantId).firstTurn;
    return color === firstTurn ? -1 : 1;
  }

  function promotionRow(color, variantId) {
    const cfg = getVariantConfig(variantId);
    return forwardDelta(color, variantId) === -1 ? 0 : cfg.size - 1;
  }

  function createInitialBoard(variantId) {
    const cfg = getVariantConfig(variantId);
    const size = cfg.size;
    const board = new Array(size * size).fill(null);
    const topColor = opponent(cfg.firstTurn);
    const bottomColor = cfg.firstTurn;

    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (!isDarkSquare(row, col)) continue;
        if (row < cfg.rowsPerSide) {
          board[coordsToSquare(row, col, size)] = { color: topColor, king: false };
        } else if (row >= size - cfg.rowsPerSide) {
          board[coordsToSquare(row, col, size)] = { color: bottomColor, king: false };
        }
      }
    }
    return board;
  }

  function positionKey(game) {
    const size = game.config.size;
    let out = game.turn + "|";
    for (let sq = 0; sq < size * size; sq += 1) {
      const p = game.board[sq];
      if (p) {
        out += sq + (p.color === "w" ? (p.king ? "W" : "w") : p.king ? "B" : "b") + ",";
      }
    }
    return out;
  }

  function createGame(variantId = "english") {
    const cfg = getVariantConfig(variantId);
    const game = {
      variant: cfg.id,
      config: cfg,
      board: createInitialBoard(cfg.id),
      turn: cfg.firstTurn,
      status: "playing", // "playing" | "win" | "draw_repetition" | "draw_no_progress"
      winner: null,
      endReason: null,
      noProgressPlies: 0,
      history: [],
      undoStack: [],
      captured: { w: [], b: [] },
      positionCounts: new Map(),
    };
    const key = positionKey(game);
    game.positionCounts.set(key, 1);
    return game;
  }

  function findEnglishCapturesFrom(game, startSq, piece) {
    const size = game.config.size;
    const fDr = forwardDelta(piece.color, game.variant);
    const promoRow = promotionRow(piece.color, game.variant);
    const results = [];

    // Temporarily vacate startSq so a king can loop back onto its own starting square.
    game.board[startSq] = null;

    function dfs(curSq, isKing, capturedSet, path, captures) {
      const { row, col } = squareToCoords(curSq, size);
      const dirs = isKing
        ? ALL_DIRS
        : [
            [fDr, -1],
            [fDr, 1],
          ];
      let extended = false;

      for (const [dr, dc] of dirs) {
        const midRow = row + dr;
        const midCol = col + dc;
        const landRow = row + 2 * dr;
        const landCol = col + 2 * dc;

        if (!inBounds(landRow, landCol, size)) continue;

        const midSq = coordsToSquare(midRow, midCol, size);
        const midPiece = game.board[midSq];
        if (!midPiece || midPiece.color === piece.color || capturedSet.has(midSq)) {
          continue;
        }

        const landSq = coordsToSquare(landRow, landCol, size);
        if (game.board[landSq] !== null) continue;

        extended = true;
        capturedSet.add(midSq);
        path.push(landSq);
        captures.push(midSq);

        if (!isKing && landRow === promoRow && game.config.crownStopsJump) {
          results.push({
            from: startSq,
            to: landSq,
            path: path.slice(),
            captures: captures.slice(),
            promotes: true,
          });
        } else {
          dfs(landSq, isKing, capturedSet, path, captures);
        }

        captures.pop();
        path.pop();
        capturedSet.delete(midSq);
      }

      if (!extended && captures.length > 0) {
        const endRow = squareToCoords(curSq, size).row;
        results.push({
          from: startSq,
          to: curSq,
          path: path.slice(),
          captures: captures.slice(),
          promotes: !piece.king && endRow === promoRow,
        });
      }
    }

    dfs(startSq, piece.king, new Set(), [startSq], []);
    game.board[startSq] = piece;
    return results;
  }

  function findInternationalCapturesFrom(game, startSq, piece) {
    const size = game.config.size;
    const promoRow = promotionRow(piece.color, game.variant);
    const results = [];

    // Vacate startSq so the piece can cross/land on it during multi-jumps,
    // while keeping already-captured enemy pieces in place on game.board until turn end.
    game.board[startSq] = null;

    function dfs(curSq, capturedSet, path, captures) {
      const { row, col } = squareToCoords(curSq, size);
      let extended = false;

      if (!piece.king) {
        // Men capture orthogonally-diagonal in all 4 directions in International draughts.
        for (const [dr, dc] of ALL_DIRS) {
          const midRow = row + dr;
          const midCol = col + dc;
          const landRow = row + 2 * dr;
          const landCol = col + 2 * dc;

          if (!inBounds(landRow, landCol, size)) continue;

          const midSq = coordsToSquare(midRow, midCol, size);
          const midPiece = game.board[midSq];
          if (!midPiece || midPiece.color === piece.color || capturedSet.has(midSq)) {
            continue;
          }

          const landSq = coordsToSquare(landRow, landCol, size);
          if (game.board[landSq] !== null) continue;

          extended = true;
          capturedSet.add(midSq);
          path.push(landSq);
          captures.push(midSq);

          dfs(landSq, capturedSet, path, captures);

          captures.pop();
          path.pop();
          capturedSet.delete(midSq);
        }
      } else {
        // Flying king: slide to an enemy piece, then land on any empty square beyond it.
        for (const [dr, dc] of ALL_DIRS) {
          let r = row + dr;
          let c = col + dc;
          while (inBounds(r, c, size)) {
            const sq = coordsToSquare(r, c, size);
            const cell = game.board[sq];
            if (cell === null) {
              r += dr;
              c += dc;
              continue;
            }
            if (cell.color === piece.color || capturedSet.has(sq)) {
              break;
            }
            // Found uncaptured enemy piece at sq. Scan landing squares beyond it.
            let lr = r + dr;
            let lc = c + dc;
            while (inBounds(lr, lc, size)) {
              const landSq = coordsToSquare(lr, lc, size);
              if (game.board[landSq] !== null) break;

              extended = true;
              capturedSet.add(sq);
              path.push(landSq);
              captures.push(sq);

              dfs(landSq, capturedSet, path, captures);

              captures.pop();
              path.pop();
              capturedSet.delete(sq);

              lr += dr;
              lc += dc;
            }
            break;
          }
        }
      }

      if (!extended && captures.length > 0) {
        const endRow = squareToCoords(curSq, size).row;
        results.push({
          from: startSq,
          to: curSq,
          path: path.slice(),
          captures: captures.slice(),
          promotes: !piece.king && endRow === promoRow,
        });
      }
    }

    dfs(startSq, new Set(), [startSq], []);
    game.board[startSq] = piece;
    return results;
  }

  function getCaptureMoves(game, color = game.turn) {
    const size = game.config.size;
    const captures = [];
    const finder = game.config.flyingKing
      ? findInternationalCapturesFrom
      : findEnglishCapturesFrom;

    for (let sq = 0; sq < size * size; sq += 1) {
      const piece = game.board[sq];
      if (!piece || piece.color !== color) continue;
      const found = finder(game, sq, piece);
      for (const m of found) {
        captures.push(m);
      }
    }

    if (captures.length === 0) return captures;

    if (game.config.majorityCapture) {
      let maxCap = 0;
      for (const m of captures) {
        if (m.captures.length > maxCap) maxCap = m.captures.length;
      }
      return captures.filter((m) => m.captures.length === maxCap);
    }

    return captures;
  }

  function getQuietMoves(game, color = game.turn) {
    const size = game.config.size;
    const fDr = forwardDelta(color, game.variant);
    const promoRow = promotionRow(color, game.variant);
    const moves = [];

    for (let sq = 0; sq < size * size; sq += 1) {
      const piece = game.board[sq];
      if (!piece || piece.color !== color) continue;
      const { row, col } = squareToCoords(sq, size);

      if (!piece.king) {
        for (const dc of [-1, 1]) {
          const nr = row + fDr;
          const nc = col + dc;
          if (!inBounds(nr, nc, size)) continue;
          const to = coordsToSquare(nr, nc, size);
          if (game.board[to] !== null) continue;
          moves.push({
            from: sq,
            to,
            path: [sq, to],
            captures: [],
            promotes: nr === promoRow,
          });
        }
      } else if (!game.config.flyingKing) {
        for (const [dr, dc] of ALL_DIRS) {
          const nr = row + dr;
          const nc = col + dc;
          if (!inBounds(nr, nc, size)) continue;
          const to = coordsToSquare(nr, nc, size);
          if (game.board[to] !== null) continue;
          moves.push({
            from: sq,
            to,
            path: [sq, to],
            captures: [],
            promotes: false,
          });
        }
      } else {
        for (const [dr, dc] of ALL_DIRS) {
          let nr = row + dr;
          let nc = col + dc;
          while (inBounds(nr, nc, size)) {
            const to = coordsToSquare(nr, nc, size);
            if (game.board[to] !== null) break;
            moves.push({
              from: sq,
              to,
              path: [sq, to],
              captures: [],
              promotes: false,
            });
            nr += dr;
            nc += dc;
          }
        }
      }
    }

    return moves;
  }

  function getLegalMoves(game, fromSq = null) {
    if (game.status !== "playing") return [];
    const captures = getCaptureMoves(game, game.turn);
    const all = captures.length > 0 ? captures : getQuietMoves(game, game.turn);
    if (fromSq === null) return all;
    return all.filter((m) => m.from === fromSq);
  }

  function hasMandatoryCapture(game) {
    if (game.status !== "playing") return false;
    return getCaptureMoves(game, game.turn).length > 0;
  }

  function formatMoveNotation(move) {
    const base =
      move.captures.length > 0
        ? move.path.map(squareNumber).join("×")
        : `${squareNumber(move.from)}-${squareNumber(move.to)}`;
    return move.promotes ? `${base} (K)` : base;
  }

  function countPieces(board, color) {
    let count = 0;
    for (let i = 0; i < board.length; i += 1) {
      if (board[i] && board[i].color === color) count += 1;
    }
    return count;
  }

  function makeMove(game, move, recordHistory = true) {
    const movingPiece = game.board[move.from];
    const prevTurn = game.turn;
    const prevStatus = game.status;
    const prevWinner = game.winner;
    const prevEndReason = game.endReason;
    const prevNoProgressPlies = game.noProgressPlies;
    const movedPieceWasKing = movingPiece.king;

    const capturedPieces = [];
    for (const capSq of move.captures) {
      const capPiece = game.board[capSq];
      capturedPieces.push({ sq: capSq, color: capPiece.color, king: capPiece.king });
      game.board[capSq] = null;
      if (recordHistory) {
        game.captured[prevTurn].push({ color: capPiece.color, king: capPiece.king });
      }
    }

    game.board[move.from] = null;
    game.board[move.to] = {
      color: prevTurn,
      king: movedPieceWasKing || move.promotes,
    };

    const isProgress = move.captures.length > 0 || !movedPieceWasKing;
    game.noProgressPlies = isProgress ? 0 : game.noProgressPlies + 1;
    game.turn = opponent(prevTurn);

    const key = positionKey(game);
    const newCount = (game.positionCounts.get(key) || 0) + 1;
    game.positionCounts.set(key, newCount);

    game.undoStack.push({
      move,
      prevTurn,
      prevStatus,
      prevWinner,
      prevEndReason,
      prevNoProgressPlies,
      movedPieceWasKing,
      capturedPieces,
      posKey: key,
    });

    if (recordHistory) {
      const entry = {
        turn: prevTurn,
        move,
        notation: formatMoveNotation(move),
      };
      game.history.push(entry);
    }

    // Evaluate terminal conditions.
    if (countPieces(game.board, game.turn) === 0) {
      game.status = "win";
      game.winner = prevTurn;
      game.endReason = "no_pieces";
    } else if (newCount >= 3) {
      game.status = "draw_repetition";
      game.winner = null;
      game.endReason = "repetition";
    } else if (game.noProgressPlies >= game.config.noProgressLimit) {
      game.status = "draw_no_progress";
      game.winner = null;
      game.endReason = "no_progress";
    } else if (recordHistory && getLegalMoves(game).length === 0) {
      game.status = "win";
      game.winner = prevTurn;
      game.endReason = "no_moves";
    }

    return recordHistory ? game.history[game.history.length - 1] : null;
  }

  function undoMove(game, undoHistory = true) {
    if (game.undoStack.length === 0) return null;
    const u = game.undoStack.pop();

    const curCount = game.positionCounts.get(u.posKey) || 1;
    if (curCount <= 1) {
      game.positionCounts.delete(u.posKey);
    } else {
      game.positionCounts.set(u.posKey, curCount - 1);
    }

    game.board[u.move.to] = null;
    game.board[u.move.from] = {
      color: u.prevTurn,
      king: u.movedPieceWasKing,
    };

    for (const cap of u.capturedPieces) {
      game.board[cap.sq] = { color: cap.color, king: cap.king };
      if (undoHistory) {
        game.captured[u.prevTurn].pop();
      }
    }

    game.turn = u.prevTurn;
    game.status = u.prevStatus;
    game.winner = u.prevWinner;
    game.endReason = u.prevEndReason;
    game.noProgressPlies = u.prevNoProgressPlies;

    if (undoHistory && game.history.length > 0) {
      return game.history.pop();
    }
    return u.move;
  }

  function resignGame(game, color) {
    if (game.status !== "playing") return false;
    const loser = color === "w" || color === "b" ? color : game.turn;
    game.status = "win";
    game.winner = opponent(loser);
    game.endReason = "resignation";
    return true;
  }

  function timeoutGame(game, color) {
    if (game.status !== "playing") return false;
    const loser = color === "w" || color === "b" ? color : game.turn;
    game.status = "win";
    game.winner = opponent(loser);
    game.endReason = "timeout";
    return true;
  }

  // ==================== AI ENGINE ====================

  function evaluateBoard(game, perspective) {
    if (game.status === "win") {
      return game.winner === perspective ? 100000 : -100000;
    }
    if (game.status === "draw_repetition" || game.status === "draw_no_progress") {
      return 0;
    }

    const size = game.config.size;
    const kingValue = game.config.flyingKing ? 420 : 320;
    const centerLow = size / 2 - 2;
    const centerHigh = size / 2 + 1;

    let score = 0;
    let myCount = 0;
    let oppCount = 0;
    const myKings = [];
    const oppPieces = [];

    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        if (!isDarkSquare(row, col)) continue;
        const sq = coordsToSquare(row, col, size);
        const piece = game.board[sq];
        if (!piece) continue;

        const sign = piece.color === perspective ? 1 : -1;
        if (piece.color === perspective) {
          myCount += 1;
          if (piece.king) myKings.push({ row, col });
        } else {
          oppCount += 1;
          oppPieces.push({ row, col });
        }

        if (piece.king) {
          let kScore = kingValue;
          if (row >= centerLow && row <= centerHigh && col >= centerLow && col <= centerHigh) {
            kScore += 22;
          } else if (row === 0 || row === size - 1 || col === 0 || col === size - 1) {
            kScore -= 12;
          }
          score += sign * kScore;
        } else {
          const fDr = forwardDelta(piece.color, game.variant);
          const advancement = fDr === -1 ? size - 1 - row : row;
          let mScore = 100 + advancement * (game.config.flyingKing ? 4 : 6);

          // Back-rank defense bonus
          if (advancement === 0) {
            mScore += 14;
          }

          // Center control
          if (col >= centerLow && col <= centerHigh) {
            mScore += 9;
          } else if (col === 0 || col === size - 1) {
            mScore -= 4;
          }

          score += sign * mScore;
        }
      }
    }

    // Endgame mop-up: bring kings closer to opponent pieces when ahead.
    if (oppCount > 0 && myCount > oppCount && myKings.length > 0 && oppCount <= 4) {
      let minDistSum = 0;
      for (const k of myKings) {
        let best = 99;
        for (const o of oppPieces) {
          const d = Math.abs(k.row - o.row) + Math.abs(k.col - o.col);
          if (d < best) best = d;
        }
        minDistSum += best;
      }
      score += Math.max(0, 20 - minDistSum * 2);
    }

    return score;
  }

  function orderMoves(moves) {
    return moves.slice().sort((a, b) => {
      const scoreA = a.captures.length * 100 + (a.promotes ? 60 : 0);
      const scoreB = b.captures.length * 100 + (b.promotes ? 60 : 0);
      return scoreB - scoreA;
    });
  }

  function quiescence(game, alpha, beta, perspective, plyLeft, searchCtx) {
    searchCtx.nodes += 1;
    if ((searchCtx.nodes & 255) === 0 && Date.now() >= searchCtx.deadline) {
      searchCtx.aborted = true;
      return 0;
    }

    if (game.status !== "playing") {
      return evaluateBoard(game, perspective);
    }

    const captures = getCaptureMoves(game, game.turn);
    if (captures.length === 0 || plyLeft <= 0) {
      return evaluateBoard(game, perspective);
    }

    const maximizing = game.turn === perspective;
    const ordered = orderMoves(captures);

    if (maximizing) {
      let best = -Infinity;
      for (const move of ordered) {
        makeMove(game, move, false);
        const val = quiescence(game, alpha, beta, perspective, plyLeft - 1, searchCtx);
        undoMove(game, false);
        if (searchCtx.aborted) return 0;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }

    let best = Infinity;
    for (const move of ordered) {
      makeMove(game, move, false);
      const val = quiescence(game, alpha, beta, perspective, plyLeft - 1, searchCtx);
      undoMove(game, false);
      if (searchCtx.aborted) return 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function alphaBeta(game, depth, alpha, beta, perspective, useQuiescence, searchCtx) {
    searchCtx.nodes += 1;
    if ((searchCtx.nodes & 255) === 0 && Date.now() >= searchCtx.deadline) {
      searchCtx.aborted = true;
      return 0;
    }

    if (game.status !== "playing") {
      const base = evaluateBoard(game, perspective);
      if (game.status === "win") {
        // Prefer faster wins and slower losses.
        return base > 0 ? base + depth * 10 : base - depth * 10;
      }
      return base;
    }

    const legal = getLegalMoves(game);
    if (legal.length === 0) {
      // Current game.turn has no legal moves and loses.
      return game.turn === perspective ? -100000 - depth * 10 : 100000 + depth * 10;
    }

    if (depth <= 0) {
      return useQuiescence
        ? quiescence(game, alpha, beta, perspective, 4, searchCtx)
        : evaluateBoard(game, perspective);
    }

    const maximizing = game.turn === perspective;
    const ordered = orderMoves(legal);

    if (maximizing) {
      let best = -Infinity;
      for (const move of ordered) {
        makeMove(game, move, false);
        const val = alphaBeta(game, depth - 1, alpha, beta, perspective, useQuiescence, searchCtx);
        undoMove(game, false);
        if (searchCtx.aborted) return 0;
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }

    let best = Infinity;
    for (const move of ordered) {
      makeMove(game, move, false);
      const val = alphaBeta(game, depth - 1, alpha, beta, perspective, useQuiescence, searchCtx);
      undoMove(game, false);
      if (searchCtx.aborted) return 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  function normalizeDifficulty(difficulty) {
    const s = String(difficulty ?? "4");
    if (["1", "2", "3", "4", "5", "6", "7", "8"].includes(s)) return s;
    if (s === "easy") return "2";
    if (s === "medium") return "4";
    if (s === "hard") return "7";
    return "4";
  }

  function chooseAiMove(game, difficulty = "4") {
    const legal = getLegalMoves(game);
    if (legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    const aiColor = game.turn;
    const level = Number(normalizeDifficulty(difficulty));

    if (level <= 2) {
      if (Math.random() < (level === 1 ? 0.6 : 0.25)) {
        return legal[Math.floor(Math.random() * legal.length)];
      }
      let bestScore = -Infinity;
      let bestMoves = [];
      for (const move of legal) {
        makeMove(game, move, false);
        const score = evaluateBoard(game, aiColor) + (Math.random() * 60 - 30);
        undoMove(game, false);
        if (score > bestScore) {
          bestScore = score;
          bestMoves = [move];
        } else if (score === bestScore) {
          bestMoves.push(move);
        }
      }
      return bestMoves[Math.floor(Math.random() * bestMoves.length)];
    }

    const depthTable = game.config.flyingKing
      ? [0, 1, 2, 2, 3, 4, 5, 6, 7]
      : [0, 1, 2, 3, 4, 5, 6, 7, 9];
    const budgetTable = [0, 50, 80, 120, 180, 260, 380, 550, 850];
    const maxDepth = depthTable[level] || 4;
    const budgetMs = budgetTable[level] || 200;
    const useQuiescence = level >= 5;

    const searchCtx = {
      nodes: 0,
      deadline: Date.now() + budgetMs,
      aborted: false,
    };

    let bestOverallMoves = [legal[0]];
    const rootMoves = orderMoves(legal);

    for (let depth = 1; depth <= maxDepth; depth += 1) {
      let bestScore = -Infinity;
      let depthBestMoves = [];
      let completedDepth = true;

      for (const move of rootMoves) {
        makeMove(game, move, false);
        const score = alphaBeta(
          game,
          depth - 1,
          -Infinity,
          Infinity,
          aiColor,
          useQuiescence,
          searchCtx
        );
        undoMove(game, false);

        if (searchCtx.aborted) {
          completedDepth = false;
          break;
        }

        if (score > bestScore) {
          bestScore = score;
          depthBestMoves = [move];
        } else if (score === bestScore) {
          depthBestMoves.push(move);
        }
      }

      if (completedDepth && depthBestMoves.length > 0) {
        bestOverallMoves = depthBestMoves;
        if (bestScore >= 90000) break; // Forced win found.
      }

      if (searchCtx.aborted || Date.now() >= searchCtx.deadline) {
        break;
      }
    }

    return bestOverallMoves[Math.floor(Math.random() * bestOverallMoves.length)];
  }

  const api = {
    VARIANTS,
    getVariantConfig,
    isDarkSquare,
    squareToCoords,
    coordsToSquare,
    squareNumber,
    createGame,
    getLegalMoves,
    getCaptureMoves,
    hasMandatoryCapture,
    makeMove,
    undoMove,
    resignGame,
    timeoutGame,
    chooseAiMove,
    evaluateBoard,
    formatMoveNotation,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.DraughtsEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
