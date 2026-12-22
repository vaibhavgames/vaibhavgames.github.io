(function (root) {
  "use strict";

  const TTT_WINNING_LINES = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];

  const SPEEDS = [0.5, 1, 2, 4];
  const INTERVAL_BY_SPEED = {
    0.5: 1300,
    1: 750,
    2: 380,
    4: 180,
  };

  function cloneCaptured(cap, keys) {
    const out = {};
    for (const k of keys) {
      out[k] = Array.isArray(cap && cap[k])
        ? cap[k].map((item) => (item && typeof item === "object" ? { ...item } : item))
        : [];
    }
    return out;
  }

  function findTttWinLine(board) {
    for (const line of TTT_WINNING_LINES) {
      const [a, b, c] = line;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return line.slice();
      }
    }
    return [];
  }

  function buildTttTimeline(entry) {
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const board = Array(9).fill(null);
    const frames = [
      {
        index: 0,
        board: board.slice(),
        fullBoard: board.slice(),
        captured: null,
        highlightSquares: [],
        moveText: "Start position",
        turn: "X",
        inCheck: false,
        winLine: [],
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const raw = String(moves[i] || "").trim();
      const m = raw.match(/^([XO])\s*(?:→|->)?\s*R(?:ow\s*)?(\d+)\s*,\s*C(?:ol\s*)?(\d+)$/i);
      if (!m) {
        return { ok: false, game: "tic-tac-toe", frames, error: `Could not parse move: ${raw}` };
      }
      const mark = m[1].toUpperCase();
      const row = Number(m[2]);
      const col = Number(m[3]);
      if (row < 1 || row > 3 || col < 1 || col > 3) {
        return { ok: false, game: "tic-tac-toe", frames, error: `Out-of-bounds move: ${raw}` };
      }
      const sq = (row - 1) * 3 + (col - 1);
      board[sq] = mark;
      const isLast = i === moves.length - 1;
      const winLine = isLast && entry.endReason !== "resignation" ? findTttWinLine(board) : [];
      frames.push({
        index: i + 1,
        board: board.slice(),
        fullBoard: board.slice(),
        captured: null,
        highlightSquares: [sq],
        moveText: raw,
        turn: mark === "X" ? "O" : "X",
        inCheck: false,
        winLine,
      });
    }

    return { ok: true, game: "tic-tac-toe", frames };
  }

  function findChessMoveBySan(Engine, game, sanRaw) {
    const clean = String(sanRaw || "").trim().replace(/[+#?!]+$/, "");
    const legal = Engine.getLegalMoves(game);

    if (clean === "O-O" || clean === "0-0") {
      return legal.find((m) => m.isCastle === "K") || null;
    }
    if (clean === "O-O-O" || clean === "0-0-0") {
      return legal.find((m) => m.isCastle === "Q") || null;
    }

    const match = clean.match(/^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/);
    if (!match) return null;

    const pieceType = match[1] || "P";
    const disambigFile = match[2] || null;
    const disambigRank = match[3] || null;
    const isCapture = Boolean(match[4]);
    const toSq = Engine.parseSquare(match[5]);
    const promo = match[6] || null;
    if (toSq === null) return null;

    const candidates = legal.filter((m) => {
      if (m.piece.type !== pieceType) return false;
      if (m.to !== toSq) return false;
      if (promo ? m.promotion !== promo : Boolean(m.promotion)) return false;
      const coords = Engine.squareToCoords(m.from);
      if (disambigFile && Engine.FILES[coords.col] !== disambigFile) return false;
      if (disambigRank && String(8 - coords.row) !== disambigRank) return false;
      return true;
    });

    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) {
      const capMatch = candidates.find((m) => Boolean(m.captured) === isCapture);
      return capMatch || candidates[0];
    }
    return null;
  }

  function snapshotChessBoard(board) {
    return board.map((p) => (p ? p.color + p.type : null));
  }

  function cloneChessFullBoard(board) {
    return board.map((p) => (p ? { color: p.color, type: p.type } : null));
  }

  function buildChessTimeline(entry) {
    const Engine = root.ChessEngine;
    if (!Engine) {
      return { ok: false, game: "chess", frames: [], error: "Chess engine is not loaded." };
    }

    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const game = Engine.createGame();
    const frames = [
      {
        index: 0,
        board: snapshotChessBoard(game.board),
        fullBoard: cloneChessFullBoard(game.board),
        captured: cloneCaptured(game.captured, ["w", "b"]),
        highlightSquares: [],
        moveText: "Start position",
        turn: game.turn,
        inCheck: false,
        winLine: [],
        fen: Engine.gameToFen(game),
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const san = String(moves[i] || "");
      const move = findChessMoveBySan(Engine, game, san);
      if (!move) {
        return { ok: false, game: "chess", frames, error: `Could not replay move ${i + 1}: ${san}` };
      }
      Engine.makeMove(game, move, true);
      frames.push({
        index: i + 1,
        board: snapshotChessBoard(game.board),
        fullBoard: cloneChessFullBoard(game.board),
        captured: cloneCaptured(game.captured, ["w", "b"]),
        highlightSquares: [move.from, move.to],
        moveText: san,
        turn: game.turn,
        inCheck: Boolean(game.inCheck),
        winLine: [],
        fen: Engine.gameToFen(game),
      });
    }

    return { ok: true, game: "chess", frames };
  }

  function parseDraughtsNums(notation) {
    const hasKing = /\(K\)/i.test(notation);
    const cleaned = String(notation || "").replace(/\(K\)/gi, "").trim();
    if (!cleaned) return { nums: [], hasKing };
    const tokens = cleaned.split(/[-×x\s]+/).filter(Boolean);
    if (tokens.some((s) => !/^\d+$/.test(s))) {
      return { nums: [], hasKing };
    }
    const nums = tokens.map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0);
    return { nums, hasKing };
  }

  function findDraughtsMove(Engine, game, notation) {
    const { nums, hasKing } = parseDraughtsNums(notation);
    if (nums.length < 2) return null;
    const legal = Engine.getLegalMoves(game);

    const exact = legal.filter((m) => {
      const pathNums = m.path.map(Engine.squareNumber);
      return pathNums.length === nums.length && pathNums.every((n, idx) => n === nums[idx]);
    });
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
      return exact.find((m) => Boolean(m.promotes) === hasKing) || exact[0];
    }

    const endpoints = legal.filter((m) => {
      const pathNums = m.path.map(Engine.squareNumber);
      return pathNums[0] === nums[0] && pathNums[pathNums.length - 1] === nums[nums.length - 1];
    });
    if (endpoints.length > 0) {
      return endpoints.find((m) => Boolean(m.promotes) === hasKing) || endpoints[0];
    }

    return null;
  }

  function snapshotDraughtsBoard(game) {
    return {
      size: game.config.size,
      cells: game.board.map((p) => (p ? p.color + (p.king ? "K" : "M") : null)),
    };
  }

  function cloneDraughtsFullBoard(board) {
    return board.map((p) => (p ? { color: p.color, king: Boolean(p.king) } : null));
  }

  function buildDraughtsTimeline(entry) {
    const Engine = root.DraughtsEngine;
    if (!Engine) {
      return { ok: false, game: "draughts", frames: [], error: "Draughts engine is not loaded." };
    }

    const variant = "international";
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const game = Engine.createGame(variant);

    const frames = [
      {
        index: 0,
        board: snapshotDraughtsBoard(game),
        fullBoard: cloneDraughtsFullBoard(game.board),
        captured: cloneCaptured(game.captured, ["w", "b"]),
        highlightSquares: [],
        moveText: "Start position",
        turn: game.turn,
        inCheck: false,
        winLine: [],
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const notation = String(moves[i] || "");
      const move = findDraughtsMove(Engine, game, notation);
      if (!move) {
        return {
          ok: false,
          game: "draughts",
          frames,
          error: `Could not replay move ${i + 1}: ${notation}`,
        };
      }
      Engine.makeMove(game, move, true);
      frames.push({
        index: i + 1,
        board: snapshotDraughtsBoard(game),
        fullBoard: cloneDraughtsFullBoard(game.board),
        captured: cloneCaptured(game.captured, ["w", "b"]),
        highlightSquares: Array.isArray(move.path) ? move.path.slice() : [move.from, move.to],
        moveText: notation,
        turn: game.turn,
        inCheck: false,
        winLine: [],
      });
    }

    return { ok: true, game: "draughts", frames };
  }

  function arimaaCharToObj(ch) {
    if (!ch) return null;
    const isGold = ch === ch.toUpperCase();
    return { color: isGold ? "g" : "s", type: ch.toUpperCase() };
  }

  function arimaaBoardCharsToFull(chars) {
    return chars.map(arimaaCharToObj);
  }

  function parseArimaaTurnTokens(Engine, line) {
    const body = String(line || "").replace(/^\d+[gs](?:\s*\(partial\))?:\s*/i, "").trim();
    if (!body) return [];
    const rawTokens = body.split(/\s+/);
    const parsed = [];

    for (const tok of rawTokens) {
      const capMatch = tok.match(/^([EMHDCRemhdcr])([a-h][1-8])x$/);
      if (capMatch) {
        const sq = Engine.parseSquare(capMatch[2]);
        if (sq !== null) {
          parsed.push({ kind: "capture", char: capMatch[1], sq });
        }
        continue;
      }

      const stepMatch = tok.match(/^([EMHDCRemhdcr])([a-h][1-8])([nsew])$/);
      if (stepMatch) {
        const fromSq = Engine.parseSquare(stepMatch[2]);
        if (fromSq !== null) {
          const { row, col } = Engine.squareToCoords(fromSq);
          const dir = stepMatch[3];
          const dr = dir === "n" ? -1 : dir === "s" ? 1 : 0;
          const dc = dir === "e" ? 1 : dir === "w" ? -1 : 0;
          const nr = row + dr;
          const nc = col + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            parsed.push({
              kind: "step",
              char: stepMatch[1],
              fromSq,
              toSq: Engine.coordsToSquare(nr, nc),
            });
          }
        }
      }
    }
    return parsed;
  }

  function parseArimaaTurnMeta(line, fallbackIdx) {
    const m = String(line || "").match(/^(\d+)([gs])/i);
    if (m) {
      return { turnNumber: Number(m[1]), mover: m[2].toLowerCase() };
    }
    return { turnNumber: Math.floor(fallbackIdx / 2) + 1, mover: fallbackIdx % 2 === 0 ? "g" : "s" };
  }

  function boardsEqual(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if ((a[i] || null) !== (b[i] || null)) return false;
    }
    return true;
  }

  function buildArimaaForward(Engine, startChars, moves) {
    const board = startChars.slice();
    const captured = { g: [], s: [] };
    const frames = [
      {
        index: 0,
        board: board.slice(),
        fullBoard: arimaaBoardCharsToFull(board),
        captured: cloneCaptured(captured, ["g", "s"]),
        highlightSquares: [],
        moveText: "Start position",
        turn: "g",
        inCheck: false,
        winLine: [],
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const line = String(moves[i] || "");
      const tokens = parseArimaaTurnTokens(Engine, line);
      const hiSet = new Set();

      for (const tok of tokens) {
        if (tok.kind === "capture") {
          const obj = arimaaCharToObj(tok.char);
          if (obj) {
            const capturer = obj.color === "g" ? "s" : "g";
            captured[capturer].push(obj);
          }
          board[tok.sq] = null;
          hiSet.add(tok.sq);
        } else if (tok.kind === "step") {
          board[tok.toSq] = board[tok.fromSq] || tok.char;
          board[tok.fromSq] = null;
          hiSet.add(tok.fromSq);
          hiSet.add(tok.toSq);
        }
      }

      const meta = parseArimaaTurnMeta(line, i);
      frames.push({
        index: i + 1,
        board: board.slice(),
        fullBoard: arimaaBoardCharsToFull(board),
        captured: cloneCaptured(captured, ["g", "s"]),
        highlightSquares: Array.from(hiSet),
        moveText: line,
        turn: meta.mover === "g" ? "s" : "g",
        inCheck: false,
        winLine: [],
      });
    }

    return frames;
  }

  function buildArimaaBackward(Engine, finalChars, moves) {
    const board = finalChars.slice();
    const revFrames = [];
    const perTurnCaptures = new Array(moves.length).fill(null).map(() => []);

    for (let i = moves.length - 1; i >= 0; i -= 1) {
      const line = String(moves[i] || "");
      const tokens = parseArimaaTurnTokens(Engine, line);
      const hiSet = new Set();
      const meta = parseArimaaTurnMeta(line, i);

      for (const tok of tokens) {
        if (tok.kind === "capture") {
          hiSet.add(tok.sq);
          const obj = arimaaCharToObj(tok.char);
          if (obj) perTurnCaptures[i].push(obj);
        } else {
          hiSet.add(tok.fromSq);
          hiSet.add(tok.toSq);
        }
      }

      revFrames.push({
        board: board.slice(),
        highlightSquares: Array.from(hiSet),
        moveText: line,
        turn: meta.mover === "g" ? "s" : "g",
      });

      for (let t = tokens.length - 1; t >= 0; t -= 1) {
        const tok = tokens[t];
        if (tok.kind === "capture") {
          board[tok.sq] = tok.char;
        } else if (tok.kind === "step") {
          board[tok.fromSq] = board[tok.toSq] || tok.char;
          board[tok.toSq] = null;
        }
      }
    }

    const startChars = board.slice();
    const captured = { g: [], s: [] };
    const frames = [
      {
        index: 0,
        board: startChars,
        fullBoard: arimaaBoardCharsToFull(startChars),
        captured: cloneCaptured(captured, ["g", "s"]),
        highlightSquares: [],
        moveText: "Start position",
        turn: "g",
        inCheck: false,
        winLine: [],
      },
    ];

    const forwardData = revFrames.reverse();
    for (let i = 0; i < forwardData.length; i += 1) {
      for (const obj of perTurnCaptures[i]) {
        const capturer = obj.color === "g" ? "s" : "g";
        captured[capturer].push(obj);
      }
      const f = forwardData[i];
      frames.push({
        index: i + 1,
        board: f.board,
        fullBoard: arimaaBoardCharsToFull(f.board),
        captured: cloneCaptured(captured, ["g", "s"]),
        highlightSquares: f.highlightSquares,
        moveText: f.moveText,
        turn: f.turn,
        inCheck: false,
        winLine: [],
      });
    }

    return frames;
  }

  function buildArimaaTimeline(entry) {
    const Engine = root.ArimaaEngine;
    if (!Engine) {
      return { ok: false, game: "arimaa", frames: [], error: "Arimaa engine is not loaded." };
    }

    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const finalChars = Array.isArray(entry.finalBoard) && entry.finalBoard.length === 64
      ? entry.finalBoard.slice()
      : null;

    if (Array.isArray(entry.initialBoard) && entry.initialBoard.length === 64) {
      return {
        ok: true,
        game: "arimaa",
        frames: buildArimaaForward(Engine, entry.initialBoard, moves),
      };
    }

    const stdBoard = Engine.createGame(true).board.map((p) =>
      p ? (p.color === "g" ? p.type : p.type.toLowerCase()) : null
    );
    const stdFrames = buildArimaaForward(Engine, stdBoard, moves);
    if (!finalChars || boardsEqual(stdFrames[stdFrames.length - 1].board, finalChars)) {
      return { ok: true, game: "arimaa", frames: stdFrames };
    }

    // Legacy saved game with custom setup: reconstruct backwards from finalBoard.
    return {
      ok: true,
      game: "arimaa",
      frames: buildArimaaBackward(Engine, finalChars, moves),
    };
  }

  function buildOthelloTimeline(entry) {
    const Engine = root.OthelloEngine;
    if (!Engine) {
      return { ok: false, game: "othello", frames: [], error: "Othello engine is not loaded." };
    }
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const game = Engine.createGame();
    const frames = [
      {
        index: 0,
        board: game.board.slice(),
        fullBoard: game.board.slice(),
        captured: null,
        highlightSquares: [],
        moveText: "Start position",
        turn: game.turn,
        inCheck: false,
        winLine: [],
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const raw = String(moves[i] || "").trim();
      const lower = raw.toLowerCase();
      if (lower === "pass" || lower === "--") {
        Engine.passTurn(game, true);
        frames.push({
          index: i + 1,
          board: game.board.slice(),
          fullBoard: game.board.slice(),
          captured: null,
          highlightSquares: [],
          moveText: "pass",
          turn: game.turn,
          inCheck: false,
          winLine: [],
        });
        continue;
      }
      const sq = Engine.parseSquare(lower);
      if (sq === null) {
        return { ok: false, game: "othello", frames, error: `Could not parse move ${i + 1}: ${raw}` };
      }
      const legal = Engine.getLegalMoves(game);
      const move = legal.find((m) => m.sq === sq);
      if (!move) {
        return { ok: false, game: "othello", frames, error: `Illegal move ${i + 1}: ${raw}` };
      }
      Engine.makeMove(game, move, true);
      frames.push({
        index: i + 1,
        board: game.board.slice(),
        fullBoard: game.board.slice(),
        captured: null,
        highlightSquares: [move.sq],
        moveText: raw,
        turn: game.turn,
        inCheck: false,
        winLine: [],
      });
    }

    return { ok: true, game: "othello", frames };
  }

  function buildConnectFourTimeline(entry) {
    const Engine = root.ConnectFourEngine;
    if (!Engine) {
      return { ok: false, game: "connect-four", frames: [], error: "Connect Four engine is not loaded." };
    }
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const game = Engine.createGame();
    const frames = [
      {
        index: 0,
        board: game.board.slice(),
        fullBoard: game.board.slice(),
        captured: null,
        highlightSquares: [],
        moveText: "Start position",
        turn: game.turn,
        inCheck: false,
        winLine: [],
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const raw = String(moves[i] || "").trim();
      const match = raw.match(/([1-7])/);
      if (!match) {
        return { ok: false, game: "connect-four", frames, error: `Could not parse move ${i + 1}: ${raw}` };
      }
      const col = Number(match[1]) - 1;
      const rec = Engine.makeMove(game, col, true);
      if (!rec) {
        return { ok: false, game: "connect-four", frames, error: `Illegal column ${i + 1}: ${raw}` };
      }
      const hi = game.winLine && game.winLine.length > 0 ? game.winLine.slice() : [rec.sq];
      frames.push({
        index: i + 1,
        board: game.board.slice(),
        fullBoard: game.board.slice(),
        captured: null,
        highlightSquares: hi,
        moveText: raw,
        turn: game.turn,
        inCheck: false,
        winLine: game.winLine ? game.winLine.slice() : [],
      });
    }

    return { ok: true, game: "connect-four", frames };
  }

  function snapshotShogiBoard(board) {
    return board.map((p) => {
      if (!p) return null;
      const base = p.promoted ? `+${p.type}` : p.type;
      return p.color === "b" ? base : base.toLowerCase();
    });
  }

  function buildShogiTimeline(entry) {
    const Engine = root.ShogiEngine;
    if (!Engine) {
      return { ok: false, game: "shogi", frames: [], error: "Shogi engine is not loaded." };
    }
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const game = Engine.createGame();
    const frames = [
      {
        index: 0,
        board: snapshotShogiBoard(game.board),
        fullBoard: Engine.cloneGame(game),
        captured: { b: game.hands.b.slice(), w: game.hands.w.slice() },
        highlightSquares: [],
        moveText: "Start position",
        turn: game.turn,
        inCheck: false,
        winLine: [],
        sfen: Engine.gameToSfen(game),
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const usi = String(moves[i] || "").trim();
      const move = Engine.parseUsiMove(game, usi);
      if (!move) {
        return { ok: false, game: "shogi", frames, error: `Could not replay move ${i + 1}: ${usi}` };
      }
      Engine.makeMove(game, move, true);
      frames.push({
        index: i + 1,
        board: snapshotShogiBoard(game.board),
        fullBoard: Engine.cloneGame(game),
        captured: { b: game.hands.b.slice(), w: game.hands.w.slice() },
        highlightSquares: move.kind === "drop" ? [move.to] : [move.from, move.to],
        moveText: usi,
        turn: game.turn,
        inCheck: Boolean(game.inCheck),
        winLine: [],
        sfen: Engine.gameToSfen(game),
      });
    }

    return { ok: true, game: "shogi", frames };
  }

  function buildGoTimeline(entry) {
    const Engine = root.GoEngine;
    if (!Engine) {
      return { ok: false, game: "go", frames: [], error: "Go engine is not loaded." };
    }
    const size = entry.variant === "13x13" ? 13 : 9;
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    const game = Engine.createGame(size);
    const frames = [
      {
        index: 0,
        board: { size, cells: game.board.slice() },
        fullBoard: Engine.cloneGame(game),
        captured: { b: game.captures.b, w: game.captures.w },
        highlightSquares: [],
        moveText: "Start position",
        turn: game.turn,
        inCheck: false,
        winLine: [],
      },
    ];

    for (let i = 0; i < moves.length; i += 1) {
      const raw = String(moves[i] || "").trim();
      const lower = raw.toLowerCase();
      if (lower === "pass" || lower === "--") {
        Engine.passTurn(game, true);
        frames.push({
          index: i + 1,
          board: { size, cells: game.board.slice() },
          fullBoard: Engine.cloneGame(game),
          captured: { b: game.captures.b, w: game.captures.w },
          highlightSquares: [],
          moveText: "pass",
          turn: game.turn,
          inCheck: false,
          winLine: [],
        });
        continue;
      }
      const sq = Engine.parseCoord(raw, size);
      if (sq === null) {
        return { ok: false, game: "go", frames, error: `Could not parse move ${i + 1}: ${raw}` };
      }
      if (game.phase === "scoring" && typeof Engine.resumeFromScoring === "function") {
        Engine.resumeFromScoring(game);
      }
      const rec = Engine.makeMove(game, sq, true);
      if (!rec) {
        return { ok: false, game: "go", frames, error: `Illegal move ${i + 1}: ${raw}` };
      }
      frames.push({
        index: i + 1,
        board: { size, cells: game.board.slice() },
        fullBoard: Engine.cloneGame(game),
        captured: { b: game.captures.b, w: game.captures.w },
        highlightSquares: [sq],
        moveText: raw,
        turn: game.turn,
        inCheck: false,
        winLine: [],
      });
    }

    return { ok: true, game: "go", frames };
  }

  function buildReplayTimeline(entry) {
    if (!entry || !entry.game) {
      return { ok: false, game: null, frames: [], error: "Invalid saved game entry." };
    }

    if (!Array.isArray(entry.moves) || entry.moves.length === 0) {
      if (entry.finalBoard) {
        return {
          ok: true,
          game: entry.game,
          frames: [
            {
              index: 0,
              board: entry.finalBoard,
              fullBoard: null,
              captured: null,
              highlightSquares: [],
              moveText: "Final position",
              turn: null,
              inCheck: false,
              winLine: [],
            },
          ],
        };
      }
      return { ok: false, game: entry.game, frames: [], error: "No moves recorded for this game." };
    }

    if (entry.game === "tic-tac-toe") return buildTttTimeline(entry);
    if (entry.game === "chess") return buildChessTimeline(entry);
    if (entry.game === "draughts") return buildDraughtsTimeline(entry);
    if (entry.game === "arimaa") return buildArimaaTimeline(entry);
    if (entry.game === "othello") return buildOthelloTimeline(entry);
    if (entry.game === "connect-four") return buildConnectFourTimeline(entry);
    if (entry.game === "shogi") return buildShogiTimeline(entry);
    if (entry.game === "go") return buildGoTimeline(entry);

    return { ok: false, game: entry.game, frames: [], error: `Unsupported game: ${entry.game}` };
  }

  function createReplayPlayer({ timeline, initialIndex = null, onFrame, onStateChange }) {
    const frames = timeline && Array.isArray(timeline.frames) ? timeline.frames : [];
    const maxIndex = Math.max(0, frames.length - 1);
    let index = initialIndex !== null
      ? Math.max(0, Math.min(maxIndex, initialIndex))
      : maxIndex;
    let playing = false;
    let speed = 1;
    let timerId = null;

    function clearTimer() {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    }

    function notifyState() {
      if (typeof onStateChange === "function") {
        onStateChange({
          index,
          maxIndex,
          playing,
          speed,
          frame: frames[index] || null,
        });
      }
    }

    function emitFrame(isStepForward) {
      if (typeof onFrame === "function" && frames[index]) {
        onFrame(frames[index], index, maxIndex, Boolean(isStepForward));
      }
      notifyState();
    }

    function scheduleNextTick() {
      clearTimer();
      if (!playing) return;
      const delay = INTERVAL_BY_SPEED[speed] || 750;
      timerId = setTimeout(() => {
        if (!playing) return;
        if (index >= maxIndex) {
          playing = false;
          notifyState();
          return;
        }
        index += 1;
        emitFrame(true);
        if (index >= maxIndex) {
          playing = false;
          notifyState();
        } else {
          scheduleNextTick();
        }
      }, delay);
    }

    function pause() {
      playing = false;
      clearTimer();
      notifyState();
    }

    function goTo(targetIdx, opts = {}) {
      const clamped = Math.max(0, Math.min(maxIndex, Number(targetIdx) || 0));
      if (!opts.keepPlaying && playing) {
        playing = false;
        clearTimer();
      }
      const isForward = clamped === index + 1;
      index = clamped;
      emitFrame(isForward);
    }

    function play() {
      if (maxIndex <= 0) return;
      if (index >= maxIndex) {
        index = 0;
        emitFrame(false);
      }
      playing = true;
      notifyState();
      scheduleNextTick();
    }

    function toggle() {
      if (playing) pause();
      else play();
    }

    function prev() {
      pause();
      if (index > 0) goTo(index - 1);
    }

    function next() {
      pause();
      if (index < maxIndex) goTo(index + 1);
    }

    function first() {
      pause();
      goTo(0);
    }

    function last() {
      pause();
      goTo(maxIndex);
    }

    function cycleSpeed() {
      const idx = SPEEDS.indexOf(speed);
      speed = SPEEDS[(idx + 1) % SPEEDS.length];
      if (playing) {
        scheduleNextTick();
      }
      notifyState();
      return speed;
    }

    function destroy() {
      playing = false;
      clearTimer();
    }

    return {
      getIndex: () => index,
      getMaxIndex: () => maxIndex,
      isPlaying: () => playing,
      getSpeed: () => speed,
      goTo,
      play,
      pause,
      toggle,
      prev,
      next,
      first,
      last,
      cycleSpeed,
      emitCurrent: () => emitFrame(false),
      destroy,
    };
  }

  function mountBoardReplayBar(mountEl, entry, player, onExit) {
    if (!mountEl) return null;

    const unit = entry && entry.game === "arimaa" ? "Turn" : "Move";
    const maxIndex = player.getMaxIndex();

    mountEl.innerHTML = `
      <div class="board-replay-bar" role="region" aria-label="Saved game replay controls">
        <div class="board-replay-top">
          <span class="board-replay-badge">🎬 Replay Mode</span>
          <button type="button" class="btn btn-secondary btn-sm" id="board-replay-exit">Exit Replay</button>
        </div>
        <div class="board-replay-readout" id="board-replay-readout">Start position</div>
        <input type="range" class="replay-scrubber" id="board-replay-scrubber" min="0" max="${maxIndex}" value="${player.getIndex()}" aria-label="Replay move position">
        <div class="replay-controls-row">
          <button type="button" class="btn btn-secondary btn-sm" id="board-replay-first" title="Start" aria-label="Jump to start">⏮</button>
          <button type="button" class="btn btn-secondary btn-sm" id="board-replay-prev" title="Previous" aria-label="Previous move">‹</button>
          <button type="button" class="btn btn-primary btn-sm replay-play-btn" id="board-replay-play" aria-label="Play or pause replay">▶ Replay</button>
          <button type="button" class="btn btn-secondary btn-sm" id="board-replay-next" title="Next" aria-label="Next move">›</button>
          <button type="button" class="btn btn-secondary btn-sm" id="board-replay-last" title="End" aria-label="Jump to end">⏭</button>
          <button type="button" class="btn btn-secondary btn-sm replay-speed-btn" id="board-replay-speed" title="Playback speed">1×</button>
        </div>
      </div>
    `;
    mountEl.classList.remove("hidden");

    const firstBtn = mountEl.querySelector("#board-replay-first");
    const prevBtn = mountEl.querySelector("#board-replay-prev");
    const playBtn = mountEl.querySelector("#board-replay-play");
    const nextBtn = mountEl.querySelector("#board-replay-next");
    const lastBtn = mountEl.querySelector("#board-replay-last");
    const speedBtn = mountEl.querySelector("#board-replay-speed");
    const scrubber = mountEl.querySelector("#board-replay-scrubber");
    const readout = mountEl.querySelector("#board-replay-readout");
    const exitBtn = mountEl.querySelector("#board-replay-exit");

    firstBtn.addEventListener("click", () => player.first());
    prevBtn.addEventListener("click", () => player.prev());
    playBtn.addEventListener("click", () => player.toggle());
    nextBtn.addEventListener("click", () => player.next());
    lastBtn.addEventListener("click", () => player.last());
    speedBtn.addEventListener("click", () => player.cycleSpeed());
    scrubber.addEventListener("input", (e) => {
      player.goTo(Number(e.target.value));
    });
    exitBtn.addEventListener("click", () => {
      if (typeof onExit === "function") onExit();
    });

    function sync(state) {
      if (!mountEl.isConnected) return;
      scrubber.value = String(state.index);
      firstBtn.disabled = state.index <= 0;
      prevBtn.disabled = state.index <= 0;
      nextBtn.disabled = state.index >= state.maxIndex;
      lastBtn.disabled = state.index >= state.maxIndex;
      playBtn.disabled = state.maxIndex <= 0;
      if (state.playing) {
        playBtn.textContent = "⏸ Pause";
      } else if (state.index >= state.maxIndex || state.index === 0) {
        playBtn.textContent = "▶ Replay";
      } else {
        playBtn.textContent = "▶ Play";
      }
      speedBtn.textContent = `${state.speed}×`;

      if (state.index === 0) {
        readout.textContent = `Start position (0 / ${state.maxIndex})`;
      } else {
        const txt = state.frame && state.frame.moveText ? state.frame.moveText : "";
        readout.textContent = `${unit} ${state.index} / ${state.maxIndex}${txt ? ` • ${txt}` : ""}`;
      }
    }

    return { sync };
  }

  function formatReadoutText(entry, state) {
    const unit = entry && entry.game === "arimaa" ? "Turn" : "Move";
    if (state.index === 0) {
      return `Start position (0 / ${state.maxIndex})`;
    }
    const txt = state.frame && state.frame.moveText ? state.frame.moveText : "";
    return `${unit} ${state.index} / ${state.maxIndex}${txt ? ` • ${txt}` : ""}`;
  }

  function formatTagDate(ts) {
    const d = Number.isFinite(ts) ? new Date(ts) : new Date();
    const yyyy = String(d.getUTCFullYear()).padStart(4, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return `${yyyy}.${mm}.${dd}`;
  }

  function resolvePlayerNames(entry, whiteCode, blackCode, aiEngineName) {
    if (entry.mode === "ai") {
      const diff = entry.difficulty ? ` (Lvl ${entry.difficulty})` : "";
      const aiLabel = `${aiEngineName}${diff}`;
      return {
        first: entry.humanSide === whiteCode ? "You" : aiLabel,
        second: entry.humanSide === blackCode ? "You" : aiLabel,
      };
    }
    return { first: "Player 1", second: "Player 2" };
  }

  function resolveResultToken(entry, firstWinSide, secondWinSide) {
    if (!entry || entry.endReason === "playing") return "*";
    if (entry.winnerSide === firstWinSide) return "1-0";
    if (entry.winnerSide === secondWinSide) return "0-1";
    if (entry.winnerSide === null || entry.winnerSide === undefined) return "1/2-1/2";
    return "*";
  }

  function formatNumberedMoves(moves, normalizeMove) {
    const pairs = [];
    for (let i = 0; i < moves.length; i += 2) {
      const num = Math.floor(i / 2) + 1;
      const m1 = normalizeMove ? normalizeMove(moves[i]) : moves[i];
      const m2 = moves[i + 1] ? ` ${normalizeMove ? normalizeMove(moves[i + 1]) : moves[i + 1]}` : "";
      pairs.push(`${num}. ${m1}${m2}`);
    }
    return pairs.join(" ");
  }

  function formatChessPgn(entry) {
    const e = entry || {};
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const players = resolvePlayerNames(e, "w", "b", "Stockfish 19");
    const result = resolveResultToken(e, "w", "b");
    const headers = [
      `[Event "Vaibhav Games Chess"]`,
      `[Site "https://vaibhavgames.github.io/chess/"]`,
      `[Date "${formatTagDate(e.endedAt || e.startedAt)}"]`,
      `[Round "-"]`,
      `[White "${players.first}"]`,
      `[Black "${players.second}"]`,
      `[Result "${result}"]`,
    ];
    if (e.endReason === "timeout") {
      headers.push(`[Termination "time forfeit"]`);
    }
    const movetext = formatNumberedMoves(moves);
    const body = movetext ? `${movetext} ${result}` : result;
    return `${headers.join("\n")}\n\n${body}`;
  }

  function formatDraughtsPdn(entry) {
    const e = entry || {};
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const firstSide = "w";
    const secondSide = "b";
    const aiName = "Scan 3.1";
    const players = resolvePlayerNames(e, "w", "b", aiName);
    const whiteName = e.mode === "pvp" ? "Player 1" : players.first;
    const blackName = e.mode === "pvp" ? "Player 2" : players.second;
    const result = resolveResultToken(e, firstSide, secondSide);
    const gameType = "20";
    const variantLabel = "International 10x10";
    const headers = [
      `[Event "Vaibhav Games Draughts (${variantLabel})"]`,
      `[Site "https://vaibhavgames.github.io/draughts/"]`,
      `[Date "${formatTagDate(e.endedAt || e.startedAt)}"]`,
      `[White "${whiteName}"]`,
      `[Black "${blackName}"]`,
      `[GameType "${gameType}"]`,
      `[Result "${result}"]`,
    ];
    if (e.endReason === "timeout") {
      headers.push(`[Termination "time forfeit"]`);
    }
    const movetext = formatNumberedMoves(moves, (m) => String(m || "").replace(/×/g, "x"));
    const body = movetext ? `${movetext} ${result}` : result;
    return `${headers.join("\n")}\n\n${body}`;
  }

  function formatArimaaSetupTokens(boardChars, color) {
    if (!Array.isArray(boardChars) || boardChars.length !== 64) return "";
    const files = "abcdefgh";
    const isGold = color === "g";
    const tokens = [];
    for (let sq = 0; sq < 64; sq += 1) {
      const ch = boardChars[sq];
      if (!ch) continue;
      const pieceIsGold = ch === ch.toUpperCase();
      if (pieceIsGold !== isGold) continue;
      const row = Math.floor(sq / 8);
      const col = sq % 8;
      tokens.push(`${ch}${files[col]}${8 - row}`);
    }
    return tokens.join(" ");
  }

  function formatArimaaNotation(entry) {
    const e = entry || {};
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const players = resolvePlayerNames(e, "g", "s", "bot_sharp");
    const result = resolveResultToken(e, "g", "s");
    const headers = [
      `[Event "Vaibhav Games Arimaa"]`,
      `[Site "https://vaibhavgames.github.io/arimaa/"]`,
      `[Date "${formatTagDate(e.endedAt || e.startedAt)}"]`,
      `[Gold "${players.first}"]`,
      `[Silver "${players.second}"]`,
      `[Result "${result}"]`,
    ];
    if (e.endReason) {
      headers.push(`[Termination "${e.endReason}"]`);
    }
    const goldSetup = formatArimaaSetupTokens(e.initialBoard, "g");
    const silverSetup = formatArimaaSetupTokens(e.initialBoard, "s");
    if (goldSetup) headers.push(`[GoldSetup "${goldSetup}"]`);
    if (silverSetup) headers.push(`[SilverSetup "${silverSetup}"]`);

    const bodyLines = moves.slice();
    if (result !== "*") bodyLines.push(result);
    return `${headers.join("\n")}\n\n${bodyLines.join("\n")}`;
  }

  function formatOthelloTranscript(entry) {
    const e = entry || {};
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const players = resolvePlayerNames(e, "b", "w", "Othello Alpha-Beta");
    const result = resolveResultToken(e, "b", "w");
    const headers = [
      `[Event "Vaibhav Games Othello"]`,
      `[Site "https://vaibhavgames.github.io/othello/"]`,
      `[Date "${formatTagDate(e.endedAt || e.startedAt)}"]`,
      `[Black "${players.first}"]`,
      `[White "${players.second}"]`,
      `[Result "${result}"]`,
    ];
    if (e.endReason === "timeout") headers.push(`[Termination "time forfeit"]`);
    const movetext = formatNumberedMoves(moves);
    const body = movetext ? `${movetext} ${result}` : result;
    return `${headers.join("\n")}\n\n${body}`;
  }

  function formatConnectFourNotation(entry) {
    const e = entry || {};
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const players = resolvePlayerNames(e, "r", "y", "Bitboard Solver");
    const result = resolveResultToken(e, "r", "y");
    const headers = [
      `[Event "Vaibhav Games Connect Four"]`,
      `[Site "https://vaibhavgames.github.io/connect-four/"]`,
      `[Date "${formatTagDate(e.endedAt || e.startedAt)}"]`,
      `[Red "${players.first}"]`,
      `[Yellow "${players.second}"]`,
      `[Result "${result}"]`,
    ];
    if (e.endReason === "timeout") headers.push(`[Termination "time forfeit"]`);
    const movetext = formatNumberedMoves(moves);
    const body = movetext ? `${movetext} ${result}` : result;
    return `${headers.join("\n")}\n\n${body}`;
  }

  function formatShogiUsi(entry) {
    const e = entry || {};
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const players = resolvePlayerNames(e, "b", "w", "Shogi Engine");
    const result = resolveResultToken(e, "b", "w");
    const headers = [
      `[Event "Vaibhav Games Shogi"]`,
      `[Site "https://vaibhavgames.github.io/shogi/"]`,
      `[Date "${formatTagDate(e.endedAt || e.startedAt)}"]`,
      `[Sente "${players.first}"]`,
      `[Gote "${players.second}"]`,
      `[Result "${result}"]`,
    ];
    if (e.endReason === "timeout") headers.push(`[Termination "time forfeit"]`);
    const movetext = formatNumberedMoves(moves);
    const body = movetext ? `${movetext} ${result}` : result;
    return `${headers.join("\n")}\n\n${body}`;
  }

  function formatGoSgf(entry) {
    const e = entry || {};
    const size = e.variant === "13x13" ? 13 : 9;
    const moves = Array.isArray(e.moves) ? e.moves : [];
    const players = resolvePlayerNames(e, "b", "w", "Go MCTS");
    let re = "Void";
    if (e.winnerSide === "b") re = "B+";
    else if (e.winnerSide === "w") re = "W+";
    else if ((e.winnerSide === null || e.winnerSide === undefined) && e.endReason !== "playing") re = "Draw";
    if (e.endReason === "resignation" && (e.winnerSide === "b" || e.winnerSide === "w")) {
      re = `${e.winnerSide.toUpperCase()}+R`;
    } else if (e.endReason === "timeout" && (e.winnerSide === "b" || e.winnerSide === "w")) {
      re = `${e.winnerSide.toUpperCase()}+T`;
    }
    const cols = "ABCDEFGHJKLMNOPQRST";
    const sgfAlpha = "abcdefghijklmnopqrs";
    const dateStr = formatTagDate(e.endedAt || e.startedAt).replace(/\./g, "-");
    const nodes = [];
    for (let i = 0; i < moves.length; i += 1) {
      const color = i % 2 === 0 ? "B" : "W";
      const raw = String(moves[i] || "").trim();
      if (raw.toLowerCase() === "pass" || raw === "--") {
        nodes.push(`;${color}[]`);
        continue;
      }
      const m = raw.toUpperCase().match(/^([A-T])(\d{1,2})$/);
      if (m) {
        const colIdx = cols.indexOf(m[1]);
        const rowNum = Number(m[2]);
        const rowIdx = size - rowNum;
        if (colIdx >= 0 && colIdx < size && rowIdx >= 0 && rowIdx < size) {
          nodes.push(`;${color}[${sgfAlpha[colIdx]}${sgfAlpha[rowIdx]}]`);
        }
      }
    }
    return `(;GM[1]FF[4]SZ[${size}]KM[6.5]DT[${dateStr}]PB[${players.first}]PW[${players.second}]RE[${re}]${nodes.join("")})`;
  }

  const api = {
    buildReplayTimeline,
    createReplayPlayer,
    mountBoardReplayBar,
    formatReadoutText,
    formatChessPgn,
    formatDraughtsPdn,
    formatArimaaNotation,
    formatOthelloTranscript,
    formatConnectFourNotation,
    formatShogiUsi,
    formatGoSgf,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.VaibhavReplay = api;
})(typeof window !== "undefined" ? window : globalThis);
