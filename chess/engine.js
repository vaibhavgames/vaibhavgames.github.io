(function (root) {
  "use strict";

  const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const PIECE_NAMES = {
    P: "Pawn",
    N: "Knight",
    B: "Bishop",
    R: "Rook",
    Q: "Queen",
    K: "King",
  };
  const PIECE_VALUES = {
    P: 100,
    N: 320,
    B: 330,
    R: 500,
    Q: 900,
    K: 20000,
  };

  // Piece-square tables from White's perspective (index 0 = a8, 63 = h1).
  const PST = {
    P: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0,
    ],
    N: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50,
    ],
    B: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20,
    ],
    R: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0,
    ],
    Q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20,
    ],
    K_MID: [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20,
    ],
    K_END: [
      -50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -30, -50,
    ],
  };

  function squareToCoords(sq) {
    return { row: Math.floor(sq / 8), col: sq % 8 };
  }

  function coordsToSquare(row, col) {
    return row * 8 + col;
  }

  function squareName(sq) {
    const { row, col } = squareToCoords(sq);
    return FILES[col] + String(8 - row);
  }

  function parseSquare(name) {
    if (!name || name === "-" || name.length !== 2) return null;
    const col = FILES.indexOf(name[0]);
    const rank = Number(name[1]);
    if (col < 0 || rank < 1 || rank > 8) return null;
    return coordsToSquare(8 - rank, col);
  }

  function opponent(color) {
    return color === "w" ? "b" : "w";
  }

  function cloneBoard(board) {
    return board.map((cell) => (cell ? { color: cell.color, type: cell.type } : null));
  }

  function createGame(fen = START_FEN) {
    const parts = fen.trim().split(/\s+/);
    const [placement, turn, castlingStr, epStr, halfStr, fullStr] = parts;

    const board = Array(64).fill(null);
    const rows = placement.split("/");
    if (rows.length !== 8) {
      throw new Error("Invalid FEN board placement");
    }

    for (let r = 0; r < 8; r += 1) {
      let c = 0;
      for (const ch of rows[r]) {
        if (ch >= "1" && ch <= "8") {
          c += Number(ch);
        } else {
          const color = ch === ch.toUpperCase() ? "w" : "b";
          const type = ch.toUpperCase();
          board[coordsToSquare(r, c)] = { color, type };
          c += 1;
        }
      }
      if (c !== 8) {
        throw new Error("Invalid FEN row width");
      }
    }

    const castling = {
      wK: castlingStr.includes("K"),
      wQ: castlingStr.includes("Q"),
      bK: castlingStr.includes("k"),
      bQ: castlingStr.includes("q"),
    };

    const game = {
      startFen: fen.trim(),
      board,
      turn: turn === "b" ? "b" : "w",
      castling,
      enPassant: parseSquare(epStr),
      halfmoveClock: Number(halfStr) || 0,
      fullmoveNumber: Number(fullStr) || 1,
      positionCounts: Object.create(null),
      history: [],
      captured: { w: [], b: [] },
      status: "playing",
      winner: null,
      inCheck: false,
    };

    const key = getPositionKey(game);
    game.positionCounts[key] = 1;
    updateGameOutcome(game);
    return game;
  }

  function findKing(board, color) {
    for (let i = 0; i < 64; i += 1) {
      const p = board[i];
      if (p && p.color === color && p.type === "K") {
        return i;
      }
    }
    return -1;
  }

  function isSquareAttacked(board, sq, byColor) {
    const { row, col } = squareToCoords(sq);

    // Pawn attacks
    const pawnDir = byColor === "w" ? 1 : -1;
    const pawnRow = row + pawnDir;
    if (pawnRow >= 0 && pawnRow < 8) {
      for (const dc of [-1, 1]) {
        const pc = col + dc;
        if (pc >= 0 && pc < 8) {
          const p = board[coordsToSquare(pawnRow, pc)];
          if (p && p.color === byColor && p.type === "P") return true;
        }
      }
    }

    // Knight attacks
    const knightOffsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of knightOffsets) {
      const r = row + dr;
      const c = col + dc;
      if (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = board[coordsToSquare(r, c)];
        if (p && p.color === byColor && p.type === "N") return true;
      }
    }

    // King attacks
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const r = row + dr;
        const c = col + dc;
        if (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const p = board[coordsToSquare(r, c)];
          if (p && p.color === byColor && p.type === "K") return true;
        }
      }
    }

    // Orthogonal rays (R, Q)
    const orthoDirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of orthoDirs) {
      let r = row + dr;
      let c = col + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = board[coordsToSquare(r, c)];
        if (p) {
          if (p.color === byColor && (p.type === "R" || p.type === "Q")) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }

    // Diagonal rays (B, Q)
    const diagDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of diagDirs) {
      let r = row + dr;
      let c = col + dc;
      while (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const p = board[coordsToSquare(r, c)];
        if (p) {
          if (p.color === byColor && (p.type === "B" || p.type === "Q")) return true;
          break;
        }
        r += dr;
        c += dc;
      }
    }

    return false;
  }

  function isKingInCheck(board, color) {
    const kingSq = findKing(board, color);
    if (kingSq === -1) return false;
    return isSquareAttacked(board, kingSq, opponent(color));
  }

  function applyRawMove(board, move) {
    const piece = board[move.from];
    board[move.from] = null;

    if (move.isEnPassant) {
      const capRow = squareToCoords(move.from).row;
      const capCol = squareToCoords(move.to).col;
      board[coordsToSquare(capRow, capCol)] = null;
    }

    board[move.to] = move.promotion
      ? { color: piece.color, type: move.promotion }
      : { color: piece.color, type: piece.type };

    if (move.isCastle) {
      const row = piece.color === "w" ? 7 : 0;
      if (move.isCastle === "K") {
        board[coordsToSquare(row, 5)] = board[coordsToSquare(row, 7)];
        board[coordsToSquare(row, 7)] = null;
      } else {
        board[coordsToSquare(row, 3)] = board[coordsToSquare(row, 0)];
        board[coordsToSquare(row, 0)] = null;
      }
    }
  }

  function generatePseudoMovesForSquare(game, sq) {
    const board = game.board;
    const piece = board[sq];
    if (!piece || piece.color !== game.turn) return [];

    const moves = [];
    const { row, col } = squareToCoords(sq);
    const enemy = opponent(piece.color);

    const pushMove = (to, opts = {}) => {
      moves.push({
        from: sq,
        to,
        piece: { color: piece.color, type: piece.type },
        captured: opts.captured !== undefined ? opts.captured : board[to],
        promotion: opts.promotion || null,
        isEnPassant: Boolean(opts.isEnPassant),
        isCastle: opts.isCastle || null,
      });
    };

    if (piece.type === "P") {
      const dir = piece.color === "w" ? -1 : 1;
      const startRow = piece.color === "w" ? 6 : 1;
      const promoRow = piece.color === "w" ? 0 : 7;

      const oneRow = row + dir;
      if (oneRow >= 0 && oneRow < 8) {
        const oneSq = coordsToSquare(oneRow, col);
        if (!board[oneSq]) {
          if (oneRow === promoRow) {
            for (const promo of ["Q", "R", "B", "N"]) {
              pushMove(oneSq, { promotion: promo });
            }
          } else {
            pushMove(oneSq);
            if (row === startRow) {
              const twoSq = coordsToSquare(row + 2 * dir, col);
              if (!board[twoSq]) {
                pushMove(twoSq);
              }
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = col + dc;
          if (nc < 0 || nc >= 8) continue;
          const capSq = coordsToSquare(oneRow, nc);
          const target = board[capSq];
          if (target && target.color === enemy) {
            if (oneRow === promoRow) {
              for (const promo of ["Q", "R", "B", "N"]) {
                pushMove(capSq, { promotion: promo });
              }
            } else {
              pushMove(capSq);
            }
          } else if (game.enPassant === capSq) {
            const epPawnSq = coordsToSquare(row, nc);
            const epPawn = board[epPawnSq];
            if (epPawn && epPawn.color === enemy && epPawn.type === "P") {
              pushMove(capSq, { captured: epPawn, isEnPassant: true });
            }
          }
        }
      }
      return moves;
    }

    if (piece.type === "N") {
      const offsets = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of offsets) {
        const r = row + dr;
        const c = col + dc;
        if (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const to = coordsToSquare(r, c);
          if (!board[to] || board[to].color === enemy) {
            pushMove(to);
          }
        }
      }
      return moves;
    }

    if (piece.type === "B" || piece.type === "R" || piece.type === "Q") {
      const dirs = [];
      if (piece.type === "B" || piece.type === "Q") {
        dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      }
      if (piece.type === "R" || piece.type === "Q") {
        dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      }
      for (const [dr, dc] of dirs) {
        let r = row + dr;
        let c = col + dc;
        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const to = coordsToSquare(r, c);
          const target = board[to];
          if (!target) {
            pushMove(to);
          } else {
            if (target.color === enemy) pushMove(to);
            break;
          }
          r += dr;
          c += dc;
        }
      }
      return moves;
    }

    if (piece.type === "K") {
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const r = row + dr;
          const c = col + dc;
          if (r >= 0 && r < 8 && c >= 0 && c < 8) {
            const to = coordsToSquare(r, c);
            if (!board[to] || board[to].color === enemy) {
              pushMove(to);
            }
          }
        }
      }

      // Castling
      const homeRow = piece.color === "w" ? 7 : 0;
      if (row === homeRow && col === 4 && !isSquareAttacked(board, sq, enemy)) {
        const kRight = piece.color === "w" ? game.castling.wK : game.castling.bK;
        const qRight = piece.color === "w" ? game.castling.wQ : game.castling.bQ;

        if (kRight) {
          const fSq = coordsToSquare(homeRow, 5);
          const gSq = coordsToSquare(homeRow, 6);
          const rook = board[coordsToSquare(homeRow, 7)];
          if (
            rook && rook.color === piece.color && rook.type === "R" &&
            !board[fSq] && !board[gSq] &&
            !isSquareAttacked(board, fSq, enemy) &&
            !isSquareAttacked(board, gSq, enemy)
          ) {
            pushMove(gSq, { isCastle: "K" });
          }
        }

        if (qRight) {
          const dSq = coordsToSquare(homeRow, 3);
          const cSq = coordsToSquare(homeRow, 2);
          const bSq = coordsToSquare(homeRow, 1);
          const rook = board[coordsToSquare(homeRow, 0)];
          if (
            rook && rook.color === piece.color && rook.type === "R" &&
            !board[dSq] && !board[cSq] && !board[bSq] &&
            !isSquareAttacked(board, dSq, enemy) &&
            !isSquareAttacked(board, cSq, enemy)
          ) {
            pushMove(cSq, { isCastle: "Q" });
          }
        }
      }
      return moves;
    }

    return moves;
  }

  function getLegalMoves(game, fromSquare = null) {
    if (game.status && game.status !== "playing") return [];
    const pseudo = [];
    if (fromSquare !== null) {
      pseudo.push(...generatePseudoMovesForSquare(game, fromSquare));
    } else {
      for (let sq = 0; sq < 64; sq += 1) {
        const p = game.board[sq];
        if (p && p.color === game.turn) {
          pseudo.push(...generatePseudoMovesForSquare(game, sq));
        }
      }
    }

    const legal = [];
    for (const move of pseudo) {
      const testBoard = cloneBoard(game.board);
      applyRawMove(testBoard, move);
      if (!isKingInCheck(testBoard, game.turn)) {
        legal.push(move);
      }
    }
    return legal;
  }

  function formatMoveSan(gameBefore, move, gameAfter) {
    if (move.isCastle === "K") {
      return addCheckSuffix("O-O", gameAfter);
    }
    if (move.isCastle === "Q") {
      return addCheckSuffix("O-O-O", gameAfter);
    }

    const toStr = squareName(move.to);
    const isCapture = Boolean(move.captured);
    let san = "";

    if (move.piece.type === "P") {
      if (isCapture) {
        san += FILES[squareToCoords(move.from).col] + "x";
      }
      san += toStr;
      if (move.promotion) {
        san += "=" + move.promotion;
      }
    } else {
      san += move.piece.type;
      // Disambiguation among other legal pieces of same type & color reaching move.to
      const sameTarget = getLegalMoves(gameBefore).filter(
        (m) =>
          m.from !== move.from &&
          m.to === move.to &&
          m.piece.type === move.piece.type &&
          m.piece.color === move.piece.color
      );
      if (sameTarget.length > 0) {
        const fromCoords = squareToCoords(move.from);
        const sameFile = sameTarget.some((m) => squareToCoords(m.from).col === fromCoords.col);
        const sameRank = sameTarget.some((m) => squareToCoords(m.from).row === fromCoords.row);
        if (!sameFile) {
          san += FILES[fromCoords.col];
        } else if (!sameRank) {
          san += String(8 - fromCoords.row);
        } else {
          san += squareName(move.from);
        }
      }
      if (isCapture) {
        san += "x";
      }
      san += toStr;
    }

    return addCheckSuffix(san, gameAfter);
  }

  function addCheckSuffix(san, gameAfter) {
    if (gameAfter.status === "checkmate") return san + "#";
    if (gameAfter.inCheck) return san + "+";
    return san;
  }

  function getPositionKey(game) {
    let boardStr = "";
    for (let i = 0; i < 64; i += 1) {
      const p = game.board[i];
      if (!p) {
        boardStr += ".";
      } else {
        boardStr += p.color === "w" ? p.type : p.type.toLowerCase();
      }
    }
    const c = game.castling;
    const castleStr =
      (c.wK ? "K" : "") + (c.wQ ? "Q" : "") + (c.bK ? "k" : "") + (c.bQ ? "q" : "") || "-";
    const ep = game.enPassant !== null ? String(game.enPassant) : "-";
    return `${boardStr}|${game.turn}|${castleStr}|${ep}`;
  }

  function isInsufficientMaterial(board) {
    const pieces = { w: [], b: [] };
    for (let i = 0; i < 64; i += 1) {
      const p = board[i];
      if (!p || p.type === "K") continue;
      if (p.type === "P" || p.type === "R" || p.type === "Q") return false;
      const { row, col } = squareToCoords(i);
      pieces[p.color].push({ type: p.type, squareColor: (row + col) % 2 });
    }

    const total = pieces.w.length + pieces.b.length;
    if (total === 0) return true; // K vs K
    if (total === 1) return true; // K+B vs K or K+N vs K
    if (
      pieces.w.length === 1 &&
      pieces.b.length === 1 &&
      pieces.w[0].type === "B" &&
      pieces.b[0].type === "B" &&
      pieces.w[0].squareColor === pieces.b[0].squareColor
    ) {
      return true;
    }
    return false;
  }

  function updateGameOutcome(game) {
    game.inCheck = isKingInCheck(game.board, game.turn);
    const legal = getLegalMoves(game);

    if (legal.length === 0) {
      if (game.inCheck) {
        game.status = "checkmate";
        game.winner = opponent(game.turn);
      } else {
        game.status = "stalemate";
        game.winner = null;
      }
      return;
    }

    if (isInsufficientMaterial(game.board)) {
      game.status = "draw_material";
      game.winner = null;
      return;
    }

    if (game.halfmoveClock >= 100) {
      game.status = "draw_fifty";
      game.winner = null;
      return;
    }

    const key = getPositionKey(game);
    if ((game.positionCounts[key] || 0) >= 3) {
      game.status = "draw_repetition";
      game.winner = null;
      return;
    }

    game.status = "playing";
    game.winner = null;
  }

  function updateCastlingRights(castling, move) {
    const next = { ...castling };
    if (move.piece.type === "K") {
      if (move.piece.color === "w") {
        next.wK = false;
        next.wQ = false;
      } else {
        next.bK = false;
        next.bQ = false;
      }
    }
    if (move.from === 63 || move.to === 63) next.wK = false;
    if (move.from === 56 || move.to === 56) next.wQ = false;
    if (move.from === 7 || move.to === 7) next.bK = false;
    if (move.from === 0 || move.to === 0) next.bQ = false;
    return next;
  }

  function makeMove(game, move, computeSan = true) {
    const snapshot = {
      board: cloneBoard(game.board),
      turn: game.turn,
      castling: { ...game.castling },
      enPassant: game.enPassant,
      halfmoveClock: game.halfmoveClock,
      fullmoveNumber: game.fullmoveNumber,
      captured: {
        w: [...game.captured.w],
        b: [...game.captured.b],
      },
      status: game.status,
      winner: game.winner,
      inCheck: game.inCheck,
    };

    const sanBefore = computeSan ? {
      board: snapshot.board,
      turn: snapshot.turn,
      castling: snapshot.castling,
      enPassant: snapshot.enPassant,
    } : null;

    applyRawMove(game.board, move);

    if (move.captured) {
      game.captured[move.piece.color].push(move.captured.type);
    }

    game.castling = updateCastlingRights(game.castling, move);

    // En passant target on double pawn push
    const fromRow = squareToCoords(move.from).row;
    const toRow = squareToCoords(move.to).row;
    if (move.piece.type === "P" && Math.abs(fromRow - toRow) === 2) {
      const epRow = (fromRow + toRow) / 2;
      game.enPassant = coordsToSquare(epRow, squareToCoords(move.from).col);
    } else {
      game.enPassant = null;
    }

    if (move.piece.type === "P" || move.captured) {
      game.halfmoveClock = 0;
    } else {
      game.halfmoveClock += 1;
    }

    if (game.turn === "b") {
      game.fullmoveNumber += 1;
    }

    game.turn = opponent(game.turn);

    const posKey = getPositionKey(game);
    game.positionCounts[posKey] = (game.positionCounts[posKey] || 0) + 1;

    updateGameOutcome(game);

    const san = computeSan ? formatMoveSan(sanBefore, move, game) : "";
    game.history.push({
      move,
      san,
      posKey,
      snapshot,
    });

    return game.history[game.history.length - 1];
  }

  function undoMove(game) {
    if (game.history.length === 0) return null;
    const entry = game.history.pop();
    const { snapshot, posKey } = entry;

    game.positionCounts[posKey] = Math.max(0, (game.positionCounts[posKey] || 1) - 1);
    game.board = snapshot.board;
    game.turn = snapshot.turn;
    game.castling = snapshot.castling;
    game.enPassant = snapshot.enPassant;
    game.halfmoveClock = snapshot.halfmoveClock;
    game.fullmoveNumber = snapshot.fullmoveNumber;
    game.captured = snapshot.captured;
    game.status = snapshot.status;
    game.winner = snapshot.winner;
    game.inCheck = snapshot.inCheck;

    return entry;
  }

  function resignGame(game, color) {
    if (game.status !== "playing") return false;
    const loser = color === "w" || color === "b" ? color : game.turn;
    game.status = "resigned";
    game.winner = opponent(loser);
    return true;
  }

  function timeoutGame(game, color) {
    if (game.status !== "playing") return false;
    const loser = color === "w" || color === "b" ? color : game.turn;
    game.status = "timeout";
    game.winner = opponent(loser);
    return true;
  }

  function isEndgame(board) {
    let nonPawnMaterial = 0;
    for (let i = 0; i < 64; i += 1) {
      const p = board[i];
      if (!p || p.type === "K" || p.type === "P") continue;
      nonPawnMaterial += PIECE_VALUES[p.type];
    }
    return nonPawnMaterial <= 2600;
  }

  function evaluateBoard(game, perspectiveColor) {
    if (game.status === "checkmate") {
      return game.winner === perspectiveColor ? 100000 : -100000;
    }
    if (game.status !== "playing") {
      return 0;
    }

    const endgame = isEndgame(game.board);
    let score = 0;

    for (let sq = 0; sq < 64; sq += 1) {
      const p = game.board[sq];
      if (!p) continue;

      const pstIndex = p.color === "w" ? sq : (7 - Math.floor(sq / 8)) * 8 + (sq % 8);
      let table;
      if (p.type === "K") {
        table = endgame ? PST.K_END : PST.K_MID;
      } else {
        table = PST[p.type];
      }

      const val = PIECE_VALUES[p.type] + table[pstIndex];
      score += p.color === perspectiveColor ? val : -val;
    }

    if (game.inCheck) {
      score += game.turn === perspectiveColor ? -25 : 25;
    }

    return score;
  }

  function scoreMoveForOrdering(move) {
    let score = 0;
    if (move.captured) {
      score += 10 * PIECE_VALUES[move.captured.type] - PIECE_VALUES[move.piece.type];
    }
    if (move.promotion) {
      score += PIECE_VALUES[move.promotion];
    }
    if (move.isCastle) {
      score += 60;
    }
    return score;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));
  }

  function quiescence(game, alpha, beta, perspectiveColor, qDepth) {
    const standPat = evaluateBoard(game, perspectiveColor);
    if (game.status !== "playing" || qDepth <= 0) {
      return standPat;
    }

    const maximizing = game.turn === perspectiveColor;
    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;

      const captures = orderMoves(
        getLegalMoves(game).filter((m) => m.captured || m.promotion)
      );
      for (const move of captures) {
        makeMove(game, move, false);
        const score = quiescence(game, alpha, beta, perspectiveColor, qDepth - 1);
        undoMove(game);
        if (score >= beta) return beta;
        if (score > alpha) alpha = score;
      }
      return alpha;
    }

    if (standPat <= alpha) return alpha;
    if (standPat < beta) beta = standPat;

    const captures = orderMoves(
      getLegalMoves(game).filter((m) => m.captured || m.promotion)
    );
    for (const move of captures) {
      makeMove(game, move, false);
      const score = quiescence(game, alpha, beta, perspectiveColor, qDepth - 1);
      undoMove(game);
      if (score <= alpha) return alpha;
      if (score < beta) beta = score;
    }
    return beta;
  }

  function alphaBeta(game, depth, alpha, beta, perspectiveColor, useQuiescence) {
    if (game.status !== "playing") {
      const base = evaluateBoard(game, perspectiveColor);
      if (game.status === "checkmate") {
        // Prefer faster mates and slower losses.
        return base > 0 ? base + depth * 100 : base - depth * 100;
      }
      return base;
    }

    if (depth <= 0) {
      return useQuiescence
        ? quiescence(game, alpha, beta, perspectiveColor, 3)
        : evaluateBoard(game, perspectiveColor);
    }

    const moves = orderMoves(getLegalMoves(game));
    const maximizing = game.turn === perspectiveColor;

    if (maximizing) {
      let best = -Infinity;
      for (const move of moves) {
        makeMove(game, move, false);
        const val = alphaBeta(game, depth - 1, alpha, beta, perspectiveColor, useQuiescence);
        undoMove(game);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }

    let best = Infinity;
    for (const move of moves) {
      makeMove(game, move, false);
      const val = alphaBeta(game, depth - 1, alpha, beta, perspectiveColor, useQuiescence);
      undoMove(game);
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

  function gameToFen(game) {
    const rows = [];
    for (let r = 0; r < 8; r += 1) {
      let empty = 0;
      let rowStr = "";
      for (let c = 0; c < 8; c += 1) {
        const p = game.board[coordsToSquare(r, c)];
        if (!p) {
          empty += 1;
        } else {
          if (empty > 0) {
            rowStr += String(empty);
            empty = 0;
          }
          rowStr += p.color === "w" ? p.type : p.type.toLowerCase();
        }
      }
      if (empty > 0) rowStr += String(empty);
      rows.push(rowStr);
    }

    let castling = "";
    if (game.castling.wK) castling += "K";
    if (game.castling.wQ) castling += "Q";
    if (game.castling.bK) castling += "k";
    if (game.castling.bQ) castling += "q";
    if (!castling) castling = "-";

    const ep = game.enPassant !== null ? squareName(game.enPassant) : "-";
    return `${rows.join("/")} ${game.turn} ${castling} ${ep} ${game.halfmoveClock} ${game.fullmoveNumber}`;
  }

  function moveToUci(move) {
    if (!move) return "";
    const base = `${squareName(move.from)}${squareName(move.to)}`;
    return move.promotion ? base + move.promotion.toLowerCase() : base;
  }

  function gameToUciPosition(game) {
    const startFen = (game && game.startFen ? game.startFen : START_FEN).trim();
    const prefix = startFen === START_FEN ? "position startpos" : `position fen ${startFen}`;
    const uciMoves = Array.isArray(game && game.history)
      ? game.history.map((h) => moveToUci(h && h.move)).filter(Boolean)
      : [];
    return uciMoves.length > 0 ? `${prefix} moves ${uciMoves.join(" ")}` : prefix;
  }

  function uciToMove(game, uciStr) {
    if (!uciStr || typeof uciStr !== "string" || uciStr.length < 4) return null;
    const from = parseSquare(uciStr.slice(0, 2));
    const to = parseSquare(uciStr.slice(2, 4));
    if (from === null || to === null) return null;
    const promo = uciStr.length >= 5 ? uciStr[4].toUpperCase() : null;
    const legal = getLegalMoves(game, from);
    return (
      legal.find(
        (m) => m.to === to && (promo ? m.promotion === promo : !m.promotion)
      ) || null
    );
  }

  function chooseAiMove(game, difficulty = "4") {
    const legal = getLegalMoves(game);
    if (legal.length === 0) return null;

    const level = Number(normalizeDifficulty(difficulty));

    if (level <= 2) {
      const captures = legal.filter((m) => m.captured);
      if (captures.length > 0 && Math.random() < (level === 1 ? 0.2 : 0.45)) {
        return captures[Math.floor(Math.random() * captures.length)];
      }
      return legal[Math.floor(Math.random() * legal.length)];
    }

    const aiColor = game.turn;
    const depth = level <= 3 ? 1 : level <= 5 ? 2 : 3;
    const useQuiescence = level >= 5;

    const ordered = orderMoves(legal);
    let bestScore = -Infinity;
    let bestMoves = [];

    for (const move of ordered) {
      makeMove(game, move, false);
      const score = alphaBeta(game, depth - 1, -Infinity, Infinity, aiColor, useQuiescence);
      undoMove(game);

      if (score > bestScore) {
        bestScore = score;
        bestMoves = [move];
      } else if (score === bestScore) {
        bestMoves.push(move);
      }
    }

    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  const api = {
    START_FEN,
    FILES,
    PIECE_NAMES,
    PIECE_VALUES,
    createGame,
    squareToCoords,
    coordsToSquare,
    squareName,
    parseSquare,
    isSquareAttacked,
    isKingInCheck,
    getLegalMoves,
    makeMove,
    undoMove,
    resignGame,
    timeoutGame,
    chooseAiMove,
    evaluateBoard,
    gameToFen,
    moveToUci,
    gameToUciPosition,
    uciToMove,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.ChessEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
