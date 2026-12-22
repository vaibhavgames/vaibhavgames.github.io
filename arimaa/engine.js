(function (root) {
  "use strict";

  const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const TRAP_SQUARES = [18, 21, 42, 45]; // c6, f6, c3, f3
  const TRAP_SET = new Set(TRAP_SQUARES);

  const STRENGTH = {
    R: 1,
    C: 2,
    D: 3,
    H: 4,
    M: 5,
    E: 6,
  };

  const PIECE_NAMES = {
    E: "Elephant",
    M: "Camel",
    H: "Horse",
    D: "Dog",
    C: "Cat",
    R: "Rabbit",
  };

  const PIECE_VALUES = {
    R: 100,
    C: 220,
    D: 320,
    H: 450,
    M: 650,
    E: 950,
  };

  const STANDARD_FRONT_ROW = ["C", "D", "H", "E", "M", "H", "D", "C"];
  const STANDARD_BACK_ROW = ["R", "R", "R", "R", "R", "R", "R", "R"];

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
    if (!name || name.length !== 2) return null;
    const col = FILES.indexOf(name[0]);
    const rank = Number(name[1]);
    if (col < 0 || rank < 1 || rank > 8) return null;
    return coordsToSquare(8 - rank, col);
  }

  function opponent(color) {
    return color === "g" ? "s" : "g";
  }

  function cloneBoard(board) {
    return board.map((p) => (p ? { color: p.color, type: p.type } : null));
  }

  function boardKey(board) {
    let out = "";
    for (let i = 0; i < 64; i += 1) {
      const p = board[i];
      if (!p) out += ".";
      else out += p.color === "g" ? p.type : p.type.toLowerCase();
    }
    return out;
  }

  function getOrthogonalNeighbors(sq) {
    const { row, col } = squareToCoords(sq);
    const neighbors = [];
    if (row > 0) neighbors.push(coordsToSquare(row - 1, col));
    if (row < 7) neighbors.push(coordsToSquare(row + 1, col));
    if (col > 0) neighbors.push(coordsToSquare(row, col - 1));
    if (col < 7) neighbors.push(coordsToSquare(row, col + 1));
    return neighbors;
  }

  function directionChar(from, to) {
    const a = squareToCoords(from);
    const b = squareToCoords(to);
    if (b.row < a.row) return "n";
    if (b.row > a.row) return "s";
    if (b.col > a.col) return "e";
    return "w";
  }

  function pieceChar(piece) {
    return piece.color === "g" ? piece.type : piece.type.toLowerCase();
  }

  function isTrap(sq) {
    return TRAP_SET.has(sq);
  }

  function hasFriendlyNeighbor(board, sq, color) {
    for (const n of getOrthogonalNeighbors(sq)) {
      const p = board[n];
      if (p && p.color === color) return true;
    }
    return false;
  }

  function isFrozen(board, sq) {
    const piece = board[sq];
    if (!piece) return false;
    const neighbors = getOrthogonalNeighbors(sq);
    let strongerEnemy = false;
    for (const n of neighbors) {
      const p = board[n];
      if (!p) continue;
      if (p.color === piece.color) return false;
      if (STRENGTH[p.type] > STRENGTH[piece.type]) {
        strongerEnemy = true;
      }
    }
    return strongerEnemy;
  }

  function resolveTraps(board) {
    const captured = [];
    for (const trapSq of TRAP_SQUARES) {
      const p = board[trapSq];
      if (p && !hasFriendlyNeighbor(board, trapSq, p.color)) {
        captured.push({ sq: trapSq, piece: p });
        board[trapSq] = null;
      }
    }
    return captured;
  }

  function applyStandardSetup(board, color) {
    const frontRow = color === "g" ? 6 : 1;
    const backRow = color === "g" ? 7 : 0;
    const frontPieces = color === "g" ? STANDARD_FRONT_ROW : [...STANDARD_FRONT_ROW].reverse();

    for (let col = 0; col < 8; col += 1) {
      board[coordsToSquare(frontRow, col)] = { color, type: frontPieces[col] };
      board[coordsToSquare(backRow, col)] = { color, type: STANDARD_BACK_ROW[col] };
    }
  }

  function randomizeSetup(board, color) {
    const rows = color === "g" ? [6, 7] : [0, 1];
    const pool = [...STANDARD_FRONT_ROW, ...STANDARD_BACK_ROW];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let idx = 0;
    for (const r of rows) {
      for (let c = 0; c < 8; c += 1) {
        board[coordsToSquare(r, c)] = { color, type: pool[idx] };
        idx += 1;
      }
    }
  }

  function createGame(skipSetup = false) {
    const board = Array(64).fill(null);
    applyStandardSetup(board, "g");
    applyStandardSetup(board, "s");

    const game = {
      board,
      phase: skipSetup ? "playing" : "setup",
      setupTurn: "g",
      turn: "g",
      turnNumber: 1,
      stepsLeft: 4,
      turnStartBoardKey: boardKey(board),
      turnSteps: [],
      lastStepPull: null, // { pullerFrom, pullerTo, candidates: [sq...] }
      captured: { g: [], s: [] }, // pieces captured BY g / BY s
      positionCounts: Object.create(null),
      turnHistory: [],
      status: "playing", // "playing" | "win"
      winner: null,
      winReason: null,
    };

    if (skipSetup) {
      const key = `${game.turnStartBoardKey}|${game.turn}`;
      game.positionCounts[key] = 1;
    }
    return game;
  }

  function swapSetupPieces(game, sqA, sqB) {
    if (game.phase !== "setup") return false;
    const pA = game.board[sqA];
    const pB = game.board[sqB];
    if (!pA || !pB || pA.color !== game.setupTurn || pB.color !== game.setupTurn) {
      return false;
    }
    game.board[sqA] = pB;
    game.board[sqB] = pA;
    return true;
  }

  function confirmSetup(game) {
    if (game.phase !== "setup") return false;
    if (game.setupTurn === "g") {
      game.setupTurn = "s";
      return true;
    }
    game.phase = "playing";
    game.turn = "g";
    game.turnNumber = 1;
    game.stepsLeft = 4;
    game.turnStartBoardKey = boardKey(game.board);
    game.turnSteps = [];
    game.lastStepPull = null;
    const key = `${game.turnStartBoardKey}|${game.turn}`;
    game.positionCounts[key] = 1;
    return true;
  }

  function isRabbitBackward(piece, from, to) {
    if (piece.type !== "R") return false;
    const fRow = squareToCoords(from).row;
    const tRow = squareToCoords(to).row;
    return piece.color === "g" ? tRow > fRow : tRow < fRow;
  }

  function cloneSnapshot(game) {
    return {
      board: cloneBoard(game.board),
      turn: game.turn,
      turnNumber: game.turnNumber,
      stepsLeft: game.stepsLeft,
      turnStartBoardKey: game.turnStartBoardKey,
      lastStepPull: game.lastStepPull
        ? {
            pullerFrom: game.lastStepPull.pullerFrom,
            pullerTo: game.lastStepPull.pullerTo,
            candidates: [...game.lastStepPull.candidates],
          }
        : null,
      captured: {
        g: [...game.captured.g],
        s: [...game.captured.s],
      },
      status: game.status,
      winner: game.winner,
      winReason: game.winReason,
    };
  }

  function restoreSnapshot(game, snap) {
    game.board = snap.board;
    game.turn = snap.turn;
    game.turnNumber = snap.turnNumber;
    game.stepsLeft = snap.stepsLeft;
    game.turnStartBoardKey = snap.turnStartBoardKey;
    game.lastStepPull = snap.lastStepPull;
    game.captured = snap.captured;
    game.status = snap.status;
    game.winner = snap.winner;
    game.winReason = snap.winReason;
  }

  function simulateAction(board, action) {
    const b = cloneBoard(board);
    const trapEvents = [];

    if (action.kind === "step") {
      b[action.to] = b[action.from];
      b[action.from] = null;
      trapEvents.push(...resolveTraps(b));
    } else if (action.kind === "push") {
      b[action.enemyTo] = b[action.enemySq];
      b[action.enemySq] = null;
      trapEvents.push(...resolveTraps(b));
      b[action.enemySq] = b[action.from];
      b[action.from] = null;
      trapEvents.push(...resolveTraps(b));
    } else if (action.kind === "pull") {
      b[action.to] = b[action.from];
      b[action.from] = null;
      trapEvents.push(...resolveTraps(b));
      if (b[action.to]) {
        b[action.from] = b[action.enemySq];
        b[action.enemySq] = null;
        trapEvents.push(...resolveTraps(b));
      }
    } else if (action.kind === "finish_pull") {
      b[action.to] = b[action.from];
      b[action.from] = null;
      trapEvents.push(...resolveTraps(b));
    }

    return { board: b, trapEvents };
  }

  function wouldViolateFinalNoChange(game, action) {
    let cost = action.kind === "push" || action.kind === "pull" ? 2 : 1;
    const { board } = simulateAction(game.board, action);
    if (action.kind === "pull" && !board[action.to]) {
      cost = 1;
    }
    if (game.stepsLeft - cost > 0) return false;
    return boardKey(board) === game.turnStartBoardKey;
  }

  function getLegalActions(game, sqFilter = null) {
    if (game.phase !== "playing" || game.status !== "playing" || game.stepsLeft <= 0) {
      return [];
    }

    const actions = [];
    const board = game.board;
    const color = game.turn;
    const enemy = opponent(color);

    // Optional finish_pull from the immediately preceding 1-step move
    if (game.lastStepPull && game.stepsLeft >= 1 && board[game.lastStepPull.pullerTo]) {
      for (const candSq of game.lastStepPull.candidates) {
        if (sqFilter !== null && sqFilter !== candSq) continue;
        if (board[candSq] && board[candSq].color === enemy) {
          const act = {
            kind: "finish_pull",
            from: candSq,
            to: game.lastStepPull.pullerFrom,
          };
          if (!wouldViolateFinalNoChange(game, act)) {
            actions.push(act);
          }
        }
      }
    }

    const startSq = sqFilter !== null ? sqFilter : 0;
    const endSq = sqFilter !== null ? sqFilter + 1 : 64;

    for (let sq = startSq; sq < endSq; sq += 1) {
      const p = board[sq];
      if (!p || p.color !== color) continue;
      if (isFrozen(board, sq)) continue;

      const neighbors = getOrthogonalNeighbors(sq);

      // 1-step moves
      for (const to of neighbors) {
        if (board[to]) continue;
        if (isRabbitBackward(p, sq, to)) continue;
        const stepAct = { kind: "step", from: sq, to };
        if (!wouldViolateFinalNoChange(game, stepAct)) {
          actions.push(stepAct);
        }
      }

      // 2-step Push & Pull
      if (game.stepsLeft >= 2) {
        for (const nSq of neighbors) {
          const nPiece = board[nSq];
          if (!nPiece || nPiece.color !== enemy) continue;
          if (STRENGTH[p.type] <= STRENGTH[nPiece.type]) continue;

          // Push: enemy moves to empty neighbor of nSq, p takes nSq
          for (const enemyTo of getOrthogonalNeighbors(nSq)) {
            if (board[enemyTo]) continue;
            const pushAct = { kind: "push", from: sq, enemySq: nSq, enemyTo };
            if (!wouldViolateFinalNoChange(game, pushAct)) {
              actions.push(pushAct);
            }
          }

          // Pull: p moves to empty neighbor of sq, enemy moves to sq
          for (const to of neighbors) {
            if (board[to]) continue;
            if (isRabbitBackward(p, sq, to)) continue;
            const pullAct = { kind: "pull", from: sq, to, enemySq: nSq };
            if (!wouldViolateFinalNoChange(game, pullAct)) {
              actions.push(pullAct);
            }
          }
        }
      }
    }

    return actions;
  }

  function applyAction(game, action) {
    if (game.phase !== "playing" || game.status !== "playing") return null;
    let cost = action.kind === "push" || action.kind === "pull" ? 2 : 1;
    if (game.stepsLeft < cost) return null;

    const snap = cloneSnapshot(game);
    const notations = [];
    const board = game.board;

    const recordTrapCaptures = (caps) => {
      for (const cap of caps) {
        notations.push(`${pieceChar(cap.piece)}${squareName(cap.sq)}x`);
        const capturer = opponent(cap.piece.color);
        game.captured[capturer].push({ color: cap.piece.color, type: cap.piece.type });
      }
    };

    if (action.kind === "step") {
      const p = board[action.from];
      const weakerNeighbors = getOrthogonalNeighbors(action.from).filter((n) => {
        const np = board[n];
        return np && np.color === opponent(p.color) && STRENGTH[p.type] > STRENGTH[np.type];
      });
      const wasFrozen = isFrozen(board, action.from);

      notations.push(`${pieceChar(p)}${squareName(action.from)}${directionChar(action.from, action.to)}`);
      board[action.to] = p;
      board[action.from] = null;
      recordTrapCaptures(resolveTraps(board));

      if (!wasFrozen && weakerNeighbors.length > 0 && board[action.to] && game.stepsLeft - 1 >= 1) {
        game.lastStepPull = {
          pullerFrom: action.from,
          pullerTo: action.to,
          candidates: weakerNeighbors,
        };
      } else {
        game.lastStepPull = null;
      }
    } else if (action.kind === "finish_pull") {
      const ep = board[action.from];
      notations.push(`${pieceChar(ep)}${squareName(action.from)}${directionChar(action.from, action.to)}`);
      board[action.to] = ep;
      board[action.from] = null;
      recordTrapCaptures(resolveTraps(board));
      game.lastStepPull = null;
    } else if (action.kind === "push") {
      const p = board[action.from];
      const ep = board[action.enemySq];
      notations.push(`${pieceChar(ep)}${squareName(action.enemySq)}${directionChar(action.enemySq, action.enemyTo)}`);
      board[action.enemyTo] = ep;
      board[action.enemySq] = null;
      recordTrapCaptures(resolveTraps(board));

      notations.push(`${pieceChar(p)}${squareName(action.from)}${directionChar(action.from, action.enemySq)}`);
      board[action.enemySq] = p;
      board[action.from] = null;
      recordTrapCaptures(resolveTraps(board));
      game.lastStepPull = null;
    } else if (action.kind === "pull") {
      const p = board[action.from];
      const ep = board[action.enemySq];
      notations.push(`${pieceChar(p)}${squareName(action.from)}${directionChar(action.from, action.to)}`);
      board[action.to] = p;
      board[action.from] = null;
      recordTrapCaptures(resolveTraps(board));

      if (board[action.to]) {
        notations.push(`${pieceChar(ep)}${squareName(action.enemySq)}${directionChar(action.enemySq, action.from)}`);
        board[action.from] = ep;
        board[action.enemySq] = null;
        recordTrapCaptures(resolveTraps(board));
      } else {
        // Puller fell into a trap on step 1, so the enemy pull step never occurs.
        cost = 1;
      }
      game.lastStepPull = null;
    }

    game.stepsLeft -= cost;
    const stepRecord = {
      action,
      notations,
      snapshot: snap,
    };
    game.turnSteps.push(stepRecord);
    return stepRecord;
  }

  function undoStep(game) {
    if (game.phase !== "playing" || game.turnSteps.length === 0) return false;
    const last = game.turnSteps.pop();
    restoreSnapshot(game, last.snapshot);
    return true;
  }

  function canEndTurn(game) {
    if (game.phase !== "playing" || game.status !== "playing") return false;
    if (game.turnSteps.length === 0) return false;
    return boardKey(game.board) !== game.turnStartBoardKey;
  }

  function hasRabbitOnGoal(board, color) {
    const goalRow = color === "g" ? 0 : 7;
    for (let col = 0; col < 8; col += 1) {
      const p = board[coordsToSquare(goalRow, col)];
      if (p && p.color === color && p.type === "R") return true;
    }
    return false;
  }

  function countRabbits(board, color) {
    let count = 0;
    for (let i = 0; i < 64; i += 1) {
      const p = board[i];
      if (p && p.color === color && p.type === "R") count += 1;
    }
    return count;
  }

  function checkTurnEndOutcome(game, mover) {
    const opp = opponent(mover);

    // Official Arimaa end-of-turn priority order
    if (hasRabbitOnGoal(game.board, mover)) {
      return { winner: mover, reason: "goal" };
    }
    if (hasRabbitOnGoal(game.board, opp)) {
      return { winner: opp, reason: "goal" };
    }
    if (countRabbits(game.board, opp) === 0) {
      return { winner: mover, reason: "elimination" };
    }
    if (countRabbits(game.board, mover) === 0) {
      return { winner: opp, reason: "elimination" };
    }

    // Immobilization check for opponent on their upcoming turn
    const oppActions = getLegalActions(game);
    if (oppActions.length === 0) {
      return { winner: mover, reason: "immobilization" };
    }

    // Threefold repetition loss for mover
    const key = `${boardKey(game.board)}|${game.turn}`;
    if ((game.positionCounts[key] || 0) >= 3) {
      return { winner: opp, reason: "repetition" };
    }

    return null;
  }

  function endTurn(game, recordHistory = true) {
    if (!canEndTurn(game)) return false;

    const mover = game.turn;
    const notationParts = game.turnSteps.flatMap((s) => s.notations);
    const turnSnapshot = {
      turnStepsCount: game.turnSteps.length,
      startSnap: game.turnSteps[0].snapshot,
    };

    game.turn = opponent(mover);
    game.stepsLeft = 4;
    game.turnStartBoardKey = boardKey(game.board);
    game.turnSteps = [];
    game.lastStepPull = null;

    const posKey = `${game.turnStartBoardKey}|${game.turn}`;
    game.positionCounts[posKey] = (game.positionCounts[posKey] || 0) + 1;

    const outcome = checkTurnEndOutcome(game, mover);
    if (outcome) {
      game.status = "win";
      game.winner = outcome.winner;
      game.winReason = outcome.reason;
    }

    if (recordHistory) {
      game.turnHistory.push({
        mover,
        turnNumber: turnSnapshot.startSnap.turnNumber,
        notation: notationParts.join(" "),
        posKey,
        startSnap: turnSnapshot.startSnap,
      });
    }

    if (mover === "s") {
      game.turnNumber += 1;
    }
    return true;
  }

  function undoFullTurn(game) {
    if (game.phase !== "playing") return false;
    if (game.turnSteps.length > 0) {
      while (game.turnSteps.length > 0) {
        undoStep(game);
      }
      return true;
    }
    if (game.turnHistory.length === 0) return false;
    const lastTurn = game.turnHistory.pop();
    game.positionCounts[lastTurn.posKey] = Math.max(0, (game.positionCounts[lastTurn.posKey] || 1) - 1);
    restoreSnapshot(game, lastTurn.startSnap);
    game.turnSteps = [];
    return true;
  }

  function resignGame(game, color) {
    if (game.status !== "playing") return false;
    const activeColor = game.phase === "setup" ? game.setupTurn : game.turn;
    const loser = color === "g" || color === "s" ? color : activeColor;
    game.status = "win";
    game.winner = opponent(loser);
    game.winReason = "resignation";
    return true;
  }

  // ---- AI Evaluation & Beam Search ----

  function evaluateBoard(board, aiColor) {
    const opp = opponent(aiColor);

    if (hasRabbitOnGoal(board, aiColor)) return 100000;
    if (hasRabbitOnGoal(board, opp)) return -100000;

    let aiRabbits = 0;
    let oppRabbits = 0;
    let score = 0;

    for (let sq = 0; sq < 64; sq += 1) {
      const p = board[sq];
      if (!p) continue;
      const isAi = p.color === aiColor;
      const { row, col } = squareToCoords(sq);
      let val = PIECE_VALUES[p.type];

      if (p.type === "R") {
        if (isAi) aiRabbits += 1;
        else oppRabbits += 1;
        const progress = p.color === "g" ? 7 - row : row;
        val += progress * progress * 4;
      } else {
        // Centralize stronger pieces toward middle rows/cols
        const centerDist = Math.abs(row - 3.5) + Math.abs(col - 3.5);
        val += Math.round((7 - centerDist) * STRENGTH[p.type] * 2.2);
      }

      if (isFrozen(board, sq)) {
        val -= Math.round(PIECE_VALUES[p.type] * 0.18);
      }

      // Penalty for sitting on a trap with only 1 friendly support
      if (isTrap(sq)) {
        let friendlyGuards = 0;
        for (const n of getOrthogonalNeighbors(sq)) {
          if (board[n] && board[n].color === p.color) friendlyGuards += 1;
        }
        if (friendlyGuards <= 1) {
          val -= 35;
        }
      }

      score += isAi ? val : -val;
    }

    if (oppRabbits === 0) return 90000;
    if (aiRabbits === 0) return -90000;

    // Trap control bonus
    for (const tSq of TRAP_SQUARES) {
      let aiGuards = 0;
      let oppGuards = 0;
      for (const n of getOrthogonalNeighbors(tSq)) {
        const p = board[n];
        if (!p) continue;
        if (p.color === aiColor) aiGuards += STRENGTH[p.type];
        else oppGuards += STRENGTH[p.type];
      }
      score += (aiGuards - oppGuards) * 3;
    }

    return score;
  }

  function generateTurnStepExtensions(board, color, stepsLeft, turnStartKey) {
    const exts = [];
    for (let sq = 0; sq < 64; sq += 1) {
      const p = board[sq];
      if (!p || p.color !== color) continue;
      if (isFrozen(board, sq)) continue;

      const neighbors = getOrthogonalNeighbors(sq);
      for (const to of neighbors) {
        if (board[to] || isRabbitBackward(p, sq, to)) continue;
        const act = { kind: "step", from: sq, to };
        const sim = simulateAction(board, act);
        if (stepsLeft - 1 === 0 && boardKey(sim.board) === turnStartKey) continue;
        exts.push({ action: act, cost: 1, board: sim.board });
      }

      if (stepsLeft >= 2) {
        const enemy = opponent(color);
        for (const nSq of neighbors) {
          const np = board[nSq];
          if (!np || np.color !== enemy || STRENGTH[p.type] <= STRENGTH[np.type]) continue;

          for (const enemyTo of getOrthogonalNeighbors(nSq)) {
            if (board[enemyTo]) continue;
            const pushAct = { kind: "push", from: sq, enemySq: nSq, enemyTo };
            const sim = simulateAction(board, pushAct);
            if (stepsLeft - 2 === 0 && boardKey(sim.board) === turnStartKey) continue;
            exts.push({ action: pushAct, cost: 2, board: sim.board });
          }

          for (const to of neighbors) {
            if (board[to] || isRabbitBackward(p, sq, to)) continue;
            const pullAct = { kind: "pull", from: sq, to, enemySq: nSq };
            const sim = simulateAction(board, pullAct);
            if (stepsLeft - 2 === 0 && boardKey(sim.board) === turnStartKey) continue;
            exts.push({ action: pullAct, cost: 2, board: sim.board });
          }
        }
      }
    }
    return exts;
  }

  function worstOpponentReplyScore(board, aiColor) {
    const opp = opponent(aiColor);
    const startKey = boardKey(board);
    const oppExts = generateTurnStepExtensions(board, opp, 4, startKey);
    let minScore = evaluateBoard(board, aiColor);

    // Check top 12 1-action (step/push/pull) replies plus quick 2-step rabbit/trap threats
    const scoredOpp = oppExts
      .map((e) => ({ ext: e, score: evaluateBoard(e.board, aiColor) }))
      .sort((a, b) => a.score - b.score)
      .slice(0, 8);

    for (const item of scoredOpp) {
      if (item.score < minScore) minScore = item.score;
      const rem = 4 - item.ext.cost;
      if (rem > 0) {
        const second = generateTurnStepExtensions(item.ext.board, opp, rem, startKey);
        for (const s of second) {
          const sc = evaluateBoard(s.board, aiColor);
          if (sc < minScore) minScore = sc;
        }
      }
    }
    return minScore;
  }

  function normalizeDifficulty(difficulty) {
    const s = String(difficulty ?? "4");
    if (["1", "2", "3", "4", "5", "6", "7", "8"].includes(s)) return s;
    if (s === "easy") return "2";
    if (s === "medium") return "4";
    if (s === "hard") return "7";
    return "4";
  }

  function chooseAiTurn(game, difficulty = "4") {
    const aiColor = game.turn;
    const startKey = game.turnStartBoardKey;
    const level = Number(normalizeDifficulty(difficulty));
    const beamWidth = level <= 2 ? 4 : level <= 4 ? 8 : level <= 6 ? 14 : 22;
    const maxSteps = level === 1 ? 2 : level === 2 ? 3 : 4;

    const seenStates = new Set();
    let frontier = [{ board: cloneBoard(game.board), actions: [], stepsUsed: 0, score: -Infinity }];
    const completedTurns = [];

    for (let ply = 0; ply < maxSteps; ply += 1) {
      const nextFrontier = [];
      for (const node of frontier) {
        const rem = maxSteps - node.stepsUsed;
        if (rem <= 0) continue;

        const exts = generateTurnStepExtensions(node.board, aiColor, rem, startKey);
        for (const ext of exts) {
          const nextStepsUsed = node.stepsUsed + ext.cost;
          const bKey = boardKey(ext.board);
          const dedupKey = `${bKey}|${nextStepsUsed}`;
          if (seenStates.has(dedupKey)) continue;
          seenStates.add(dedupKey);

          const sc = evaluateBoard(ext.board, aiColor);
          const nextNode = {
            board: ext.board,
            actions: [...node.actions, ext.action],
            stepsUsed: nextStepsUsed,
            score: sc,
          };

          if (bKey !== startKey) {
            completedTurns.push(nextNode);
          }
          if (nextStepsUsed < maxSteps) {
            nextFrontier.push(nextNode);
          }
        }
      }

      nextFrontier.sort((a, b) => b.score - a.score);
      frontier = nextFrontier.slice(0, beamWidth);
      if (frontier.length === 0) break;
    }

    if (completedTurns.length === 0) return [];

    completedTurns.sort((a, b) => b.score - a.score);

    if (level <= 2) {
      const poolSize = Math.min(completedTurns.length, Math.max(3, Math.ceil(completedTurns.length * (level === 1 ? 0.55 : 0.3))));
      return completedTurns[Math.floor(Math.random() * poolSize)].actions;
    }

    if (level >= 6) {
      // Immediate winning turn shortcut
      if (completedTurns[0].score >= 90000) {
        return completedTurns[0].actions;
      }
      const candidates = completedTurns.slice(0, level >= 7 ? 6 : 4);
      let best = candidates[0];
      let bestVal = -Infinity;
      for (const cand of candidates) {
        const val = worstOpponentReplyScore(cand.board, aiColor) + cand.score * 0.15;
        if (val > bestVal) {
          bestVal = val;
          best = cand;
        }
      }
      return best.actions;
    }

    return completedTurns[0].actions;
  }

  const api = {
    FILES,
    TRAP_SQUARES,
    STRENGTH,
    PIECE_NAMES,
    squareToCoords,
    coordsToSquare,
    squareName,
    parseSquare,
    isTrap,
    isFrozen,
    resolveTraps,
    applyStandardSetup,
    randomizeSetup,
    createGame,
    swapSetupPieces,
    confirmSetup,
    getLegalActions,
    applyAction,
    undoStep,
    canEndTurn,
    endTurn,
    undoFullTurn,
    resignGame,
    chooseAiTurn,
    boardKey,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.ArimaaEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
