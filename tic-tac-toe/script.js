const WINNING_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const STORAGE_KEY = "vaibhav_ttt_scores_v1";

/**
 * Pure game-logic helpers (also exportable for automated tests).
 */
function checkWinner(board) {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  return null;
}

function getAvailableMoves(board) {
  const moves = [];
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === null) {
      moves.push(i);
    }
  }
  return moves;
}

function isBoardFull(board) {
  return board.every((cell) => cell !== null);
}

function minimax(board, depth, isMaximizing, aiMark, humanMark) {
  const result = checkWinner(board);
  if (result) {
    return result.winner === aiMark ? 10 - depth : depth - 10;
  }
  if (isBoardFull(board)) {
    return 0;
  }

  const moves = getAvailableMoves(board);
  if (isMaximizing) {
    let bestScore = -Infinity;
    for (const move of moves) {
      board[move] = aiMark;
      const score = minimax(board, depth + 1, false, aiMark, humanMark);
      board[move] = null;
      if (score > bestScore) {
        bestScore = score;
      }
    }
    return bestScore;
  }

  let bestScore = Infinity;
  for (const move of moves) {
    board[move] = humanMark;
    const score = minimax(board, depth + 1, true, aiMark, humanMark);
    board[move] = null;
    if (score < bestScore) {
      bestScore = score;
    }
  }
  return bestScore;
}

function findImmediateWinningMove(board, mark) {
  for (const move of getAvailableMoves(board)) {
    board[move] = mark;
    const result = checkWinner(board);
    board[move] = null;
    if (result && result.winner === mark) {
      return move;
    }
  }
  return null;
}

function normalizeDifficulty(difficulty) {
  const s = String(difficulty ?? "4");
  if (["1", "2", "3", "4", "5", "6", "7", "8"].includes(s)) return s;
  if (s === "easy") return "2";
  if (s === "medium") return "4";
  if (s === "hard") return "8";
  return "4";
}

function evaluateTacticalBoard(board, aiMark, humanMark) {
  const res = checkWinner(board);
  if (res) return res.winner === aiMark ? 100 : -100;
  let score = 0;
  for (const [a, b, c] of WINNING_LINES) {
    const line = [board[a], board[b], board[c]];
    const aiCount = line.filter((x) => x === aiMark).length;
    const huCount = line.filter((x) => x === humanMark).length;
    if (aiCount > 0 && huCount === 0) score += aiCount === 2 ? 12 : 2;
    else if (huCount > 0 && aiCount === 0) score -= huCount === 2 ? 14 : 2;
  }
  if (board[4] === aiMark) score += 3;
  else if (board[4] === humanMark) score -= 3;
  return score;
}

function alphaBetaBounded(board, depth, maxDepth, alpha, beta, isMaximizing, aiMark, humanMark) {
  const result = checkWinner(board);
  if (result) {
    return result.winner === aiMark ? 100 - depth : depth - 100;
  }
  if (isBoardFull(board)) return 0;
  if (depth >= maxDepth) {
    return evaluateTacticalBoard(board, aiMark, humanMark);
  }

  const moves = getAvailableMoves(board);
  if (isMaximizing) {
    let best = -Infinity;
    for (const move of moves) {
      board[move] = aiMark;
      const sc = alphaBetaBounded(board, depth + 1, maxDepth, alpha, beta, false, aiMark, humanMark);
      board[move] = null;
      if (sc > best) best = sc;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    board[move] = humanMark;
    const sc = alphaBetaBounded(board, depth + 1, maxDepth, alpha, beta, true, aiMark, humanMark);
    board[move] = null;
    if (sc < best) best = sc;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
  }
  return best;
}

function chooseAiMove(board, aiMark, difficulty = "4") {
  const moves = getAvailableMoves(board);
  if (moves.length === 0) {
    return null;
  }

  const level = Number(normalizeDifficulty(difficulty));
  const humanMark = aiMark === "X" ? "O" : "X";

  if (level === 1) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const winMove = findImmediateWinningMove(board, aiMark);
  if (winMove !== null && (level >= 3 || Math.random() < 0.75)) {
    return winMove;
  }

  const blockMove = findImmediateWinningMove(board, humanMark);
  if (level === 2) {
    return moves[Math.floor(Math.random() * moves.length)];
  }
  if (level === 3) {
    if (blockMove !== null && Math.random() < 0.55) return blockMove;
    return moves[Math.floor(Math.random() * moves.length)];
  }
  if (level === 4) {
    if (blockMove !== null && Math.random() < 0.9) return blockMove;
    if (board[4] === null && Math.random() < 0.65) return 4;
    return moves[Math.floor(Math.random() * moves.length)];
  }

  // Opening shortcut on an empty board saves unnecessary recursion.
  if (moves.length === 9 && level >= 7) {
    const openings = [0, 2, 4, 6, 8];
    return openings[Math.floor(Math.random() * openings.length)];
  }

  const maxDepth = level === 5 ? 2 : level === 6 ? 4 : 9;
  const scored = moves.map((move) => {
    board[move] = aiMark;
    const score =
      maxDepth >= 9
        ? minimax(board, 0, false, aiMark, humanMark)
        : alphaBetaBounded(board, 1, maxDepth, -Infinity, Infinity, false, aiMark, humanMark);
    board[move] = null;
    return { move, score };
  });

  scored.sort((a, b) => b.score - a.score);

  if (level === 5 && scored.length > 1 && Math.random() < 0.25) {
    const pool = scored.slice(0, Math.min(3, scored.length));
    return pool[Math.floor(Math.random() * pool.length)].move;
  }
  if (level === 6 && scored.length > 1 && Math.random() < 0.12) {
    return scored[1].move;
  }
  if (level === 7 && scored.length > 1 && Math.random() < 0.08) {
    const nonLosing = scored.filter((s) => s.score >= 0);
    if (nonLosing.length > 1) {
      return nonLosing[Math.floor(Math.random() * nonLosing.length)].move;
    }
  }

  const bestScore = scored[0].score;
  const bestMoves = scored.filter((s) => s.score === bestScore).map((s) => s.move);
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

if (typeof document !== "undefined") {
  const Storage = window.VaibhavStorage || null;
  const Glicko2 = window.VaibhavGlicko2 || null;
  const HistoryUI = window.VaibhavHistoryUI || null;
  const Replay = window.VaibhavReplay || null;
  const BoardNav = window.VaibhavBoardNav || null;
  const GAME_ID = "tic-tac-toe";

  function loadPreferences() {
    if (Storage) {
      return Storage.getPreferences(GAME_ID);
    }
    return { mode: "ai", difficulty: "4", humanSymbol: "X", soundEnabled: true };
  }

  const initialPrefs = loadPreferences();

  const state = {
    board: Array(9).fill(null),
    currentTurn: "X",
    mode: initialPrefs.mode || "ai", // "ai" | "pvp"
    difficulty: normalizeDifficulty(initialPrefs.difficulty), // "1" .. "8"
    humanSymbol: initialPrefs.humanSymbol || "X",
    isGameOver: false,
    isAiThinking: false,
    soundEnabled: initialPrefs.soundEnabled !== false,
    scores: loadScores(),
    moves: [], // { index, mark, notation }
    winLine: [],
    winner: null,
    endReason: null,
    startedAt: Date.now(),
    recorded: false,
    lastRatingChange: null,
    aiTimerId: null,
    audioCtx: null,
    replay: null,
  };

  const controlsSectionEl = document.querySelector(".controls");
  const replayMountEl = document.getElementById("replay-mount");

  const boardEl = document.getElementById("board");
  const cells = Array.from(document.querySelectorAll(".cell"));
  const statusEl = document.getElementById("status");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const scoreXEl = document.getElementById("score-x");
  const scoreOEl = document.getElementById("score-o");
  const scoreDrawEl = document.getElementById("score-draw");
  const labelXEl = document.getElementById("label-x");
  const labelOEl = document.getElementById("label-o");
  const ratingXEl = document.getElementById("rating-x");
  const ratingOEl = document.getElementById("rating-o");
  const playerRatingChip = document.getElementById("player-rating-chip");
  const engineRatingChip = document.getElementById("engine-rating-chip");
  const difficultyGroup = document.getElementById("difficulty-group");
  const difficultyLockNote = document.getElementById("difficulty-lock-note");
  const engineLevelBadge = document.getElementById("engine-level-badge");
  const difficultyButtons = Array.from(document.querySelectorAll("[data-difficulty]"));
  const symbolGroup = document.getElementById("symbol-group");
  const newRoundBtn = document.getElementById("new-round-btn");
  const resignBtn = document.getElementById("resign-btn");
  const resetScoresBtn = document.getElementById("reset-scores-btn");
  const statsBtn = document.getElementById("stats-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundIconEl = document.getElementById("sound-icon");

  function loadScores() {
    if (Storage) {
      return Storage.getScoreboard(GAME_ID);
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { X: 0, O: 0, draw: 0 };
      }
      const parsed = JSON.parse(raw);
      return {
        X: Number.isFinite(parsed.X) ? parsed.X : 0,
        O: Number.isFinite(parsed.O) ? parsed.O : 0,
        draw: Number.isFinite(parsed.draw) ? parsed.draw : 0,
      };
    } catch {
      return { X: 0, O: 0, draw: 0 };
    }
  }

  function saveScores() {
    if (Storage) {
      Storage.setScoreboard(GAME_ID, state.scores);
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.scores));
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  function savePreferences() {
    if (!Storage) return;
    Storage.savePreferences(GAME_ID, {
      mode: state.mode,
      difficulty: state.difficulty,
      humanSymbol: state.humanSymbol,
      soundEnabled: state.soundEnabled,
    });
  }

  function persistActiveGame() {
    if (!Storage || state.replay) return;
    Storage.saveActiveGame(GAME_ID, {
      board: state.board,
      currentTurn: state.currentTurn,
      mode: state.mode,
      difficulty: state.difficulty,
      humanSymbol: state.humanSymbol,
      isGameOver: state.isGameOver,
      isFinished: state.isGameOver,
      hasProgress: state.moves.length > 0 && !state.isGameOver,
      moves: state.moves,
      winLine: state.winLine,
      winner: state.winner,
      endReason: state.endReason,
      startedAt: state.startedAt,
      recorded: state.recorded,
      savedAt: Date.now(),
    });
  }

  function formatMoveNotation(index, mark) {
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;
    return `${mark} → R${row},C${col}`;
  }

  function renderMoveHistory() {
    if (!moveListEl || !moveCountEl) return;

    if (state.replay) {
      const moves = Array.isArray(state.replay.entry.moves) ? state.replay.entry.moves : [];
      const activeIdx = state.replay.index;
      moveCountEl.textContent = `${moves.length} ${moves.length === 1 ? "move" : "moves"}`;

      if (moves.length === 0) {
        moveListEl.innerHTML = `<li class="move-empty">No moves recorded</li>`;
        return;
      }

      const escapeHtml = (t) => String(t ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
      moveListEl.innerHTML = moves
        .map((m, idx) => {
          return `<li class="move-row"><button type="button" class="replay-move-btn replay-move-line-btn${activeIdx === idx + 1 ? " active" : ""}" data-replay-ply="${idx + 1}"><span class="move-num">${idx + 1}.</span> ${escapeHtml(m)}</button></li>`;
        })
        .join("");

      moveListEl.querySelectorAll(".replay-move-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (state.replay && state.replay.player) {
            state.replay.player.goTo(Number(btn.dataset.replayPly));
          }
        });
      });
      const activeEl = moveListEl.querySelector(".replay-move-btn.active");
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
      return;
    }

    const count = state.moves.length;
    moveCountEl.textContent = `${count} ${count === 1 ? "move" : "moves"}`;

    if (count === 0) {
      moveListEl.innerHTML = `<li class="move-empty">No moves yet</li>`;
      return;
    }

    moveListEl.innerHTML = state.moves
      .map((m, idx) => {
        const cls = m.mark === "X" ? "mark-x" : "mark-o";
        const row = Math.floor(m.index / 3) + 1;
        const col = (m.index % 3) + 1;
        return `<li class="move-row"><span class="move-num">${idx + 1}.</span><span><span class="${cls}">${m.mark}</span> → Row ${row}, Col ${col}</span></li>`;
      })
      .join("");
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function recordOutcomeIfNeeded() {
    if (!Storage || state.recorded) return;
    state.recorded = true;

    let outcomeForUser = "draw";
    if (state.winner) {
      if (state.mode === "ai") {
        outcomeForUser = state.winner === state.humanSymbol ? "win" : "loss";
      } else {
        outcomeForUser = state.winner === "X" ? "p1_win" : "p2_win";
      }
    }

    let resultLabel = "Draw";
    if (state.endReason === "resignation") {
      const loser = state.winner === "X" ? "O" : "X";
      if (state.mode === "ai") {
        resultLabel = `AI (${state.winner}) wins — you resigned`;
      } else {
        resultLabel = `Player ${state.winner} wins — Player ${loser} resigned`;
      }
    } else if (state.winner) {
      if (state.mode === "ai") {
        resultLabel =
          state.winner === state.humanSymbol
            ? `You win (${state.winner})`
            : `AI wins (${state.winner})`;
      } else {
        resultLabel = `Player ${state.winner} wins`;
      }
    }

    const entry = Storage.recordCompletedGame(GAME_ID, {
      mode: state.mode,
      difficulty: state.mode === "ai" ? state.difficulty : null,
      humanSide: state.mode === "ai" ? state.humanSymbol : null,
      winnerSide: state.winner,
      firstPlayerSide: "X",
      outcomeForUser,
      endReason: state.endReason || (state.winner ? "win" : "draw"),
      resultLabel,
      moveCount: state.moves.length,
      moves: state.moves.map((m) => m.notation),
      finalBoard: [...state.board],
      startedAt: state.startedAt,
      endedAt: Date.now(),
    });
    if (entry && entry.ratingChange) {
      state.lastRatingChange = entry.ratingChange;
    }
  }

  function playTone(frequency, duration, type = "sine", delay = 0) {
    if (!state.soundEnabled) {
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!state.audioCtx) {
      state.audioCtx = new AudioCtx();
    }
    if (state.audioCtx.state === "suspended") {
      state.audioCtx.resume().catch(() => {});
    }

    const startTime = state.audioCtx.currentTime + delay;
    const osc = state.audioCtx.createOscillator();
    const gain = state.audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, startTime);

    gain.gain.setValueAtTime(0.08, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(state.audioCtx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  const Sounds = window.VaibhavSounds || null;
  const Pieces = window.VaibhavPieces || null;

  function playMoveSound(mark) {
    if (!state.soundEnabled) return;
    if (Sounds) {
      Sounds.play(mark === "X" ? "move" : "step");
      return;
    }
    playTone(mark === "X" ? 520 : 410, 0.09, "triangle");
  }

  function playWinSound() {
    if (!state.soundEnabled) return;
    if (Sounds) {
      Sounds.play("win");
      return;
    }
    playTone(523.25, 0.12, "sine", 0);
    playTone(659.25, 0.12, "sine", 0.1);
    playTone(783.99, 0.22, "sine", 0.2);
  }

  function playDrawSound() {
    if (!state.soundEnabled) return;
    if (Sounds) {
      Sounds.play("draw");
      return;
    }
    playTone(330, 0.12, "sine", 0);
    playTone(293.66, 0.18, "sine", 0.12);
  }

  function playResignSound() {
    if (!state.soundEnabled) return;
    if (Sounds) {
      Sounds.play("resign");
      return;
    }
    playTone(349.23, 0.14, "sine", 0);
    playTone(293.66, 0.2, "sine", 0.12);
  }

  function getAiSymbol() {
    return state.humanSymbol === "X" ? "O" : "X";
  }

  function isDifficultyLocked() {
    return !state.isGameOver && state.moves.length > 0;
  }

  function syncDifficultyLock() {
    const locked = isDifficultyLocked();
    if (difficultyGroup) {
      difficultyGroup.classList.toggle("is-locked", locked);
      const levelsEl = difficultyGroup.querySelector(".segmented-levels");
      if (levelsEl) {
        levelsEl.setAttribute("aria-disabled", String(locked));
        if (locked) {
          levelsEl.title = "AI level is locked during a round. Start a new round to change.";
        } else {
          levelsEl.removeAttribute("title");
        }
      }
    }
    if (difficultyLockNote) {
      difficultyLockNote.classList.toggle("hidden", !locked);
    }
    difficultyButtons.forEach((btn) => {
      btn.disabled = locked;
    });
  }

  function formatRatingVal(ratingObj) {
    if (Glicko2 && typeof Glicko2.formatRating === "function") return Glicko2.formatRating(ratingObj);
    const r = Math.round(Number.isFinite(ratingObj?.rating) ? ratingObj.rating : 1500);
    return (Number.isFinite(ratingObj?.rd) ? ratingObj.rd : 500) > 110 ? `${r}?` : String(r);
  }

  function deltaBadgeHtml(delta) {
    if (!Number.isFinite(delta)) return "";
    const rounded = Math.round(delta);
    const cls = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
    const text = rounded > 0 ? `+${rounded}` : String(rounded);
    return `<span class="rating-delta ${cls}">${text}</span>`;
  }

  function renderRatings() {
    if (!Storage || typeof Storage.getPlayerRating !== "function") return;
    const r = state.replay;
    const mode = r ? r.entry.mode : state.mode;
    const humanSymbol = r ? r.entry.humanSide : state.humanSymbol;

    if (mode !== "ai") {
      if (ratingXEl) ratingXEl.classList.add("hidden");
      if (ratingOEl) ratingOEl.classList.add("hidden");
      return;
    }

    if (r) {
      const rc = r.entry.ratingChange;
      if (rc) {
        const setReplayEl = (el, sym) => {
          if (!el) return;
          const isHuman = sym === humanSymbol;
          const val = isHuman ? rc.playerAfter : rc.engineAfter;
          const d = isHuman ? rc.playerDelta : rc.engineDelta;
          el.innerHTML = `${val}${deltaBadgeHtml(d)}`;
          el.classList.remove("hidden");
        };
        setReplayEl(ratingXEl, "X");
        setReplayEl(ratingOEl, "O");
      } else {
        if (ratingXEl) ratingXEl.classList.add("hidden");
        if (ratingOEl) ratingOEl.classList.add("hidden");
      }
      return;
    }

    const pRating = Storage.getPlayerRating(GAME_ID);
    const eRating = Storage.getEngineRating(GAME_ID, state.difficulty);
    const rc = state.isGameOver ? state.lastRatingChange : null;

    const setLiveEl = (el, sym) => {
      if (!el) return;
      const isHuman = sym === humanSymbol;
      const rObj = isHuman ? pRating : eRating;
      const d = rc ? (isHuman ? rc.playerDelta : rc.engineDelta) : null;
      el.innerHTML = `${formatRatingVal(rObj)}${deltaBadgeHtml(d)}`;
      el.title = rObj ? `Glicko-2 rating (RD ±${Math.round(rObj.rd)})` : "";
      el.classList.remove("hidden");
    };
    setLiveEl(ratingXEl, "X");
    setLiveEl(ratingOEl, "O");

    if (playerRatingChip && pRating) {
      const pd = rc ? deltaBadgeHtml(rc.playerDelta) : "";
      playerRatingChip.innerHTML = `You <strong>${formatRatingVal(pRating)}</strong>${pd}`;
      playerRatingChip.title = `Your Glicko-2 rating (RD ±${Math.round(pRating.rd)})`;
    }
    if (engineRatingChip && eRating) {
      const ed = rc ? deltaBadgeHtml(rc.engineDelta) : "";
      engineRatingChip.innerHTML = `Lvl ${state.difficulty} <strong>${formatRatingVal(eRating)}</strong>${ed}`;
      engineRatingChip.title = `Engine Glicko-2 rating (RD ±${Math.round(eRating.rd)})`;
    }

    const allEngine = Storage.getAllEngineRatings(GAME_ID);
    if (allEngine) {
      difficultyButtons.forEach((btn) => {
        if (!btn.dataset.baseTitle) btn.dataset.baseTitle = btn.title || "";
        const er = allEngine[btn.dataset.difficulty];
        if (er) {
          btn.title = `${btn.dataset.baseTitle} • Rating ${formatRatingVal(er)}`;
        }
      });
    }
  }

  function updateLabels() {
    const r = state.replay;
    if (r) {
      if (controlsSectionEl) controlsSectionEl.classList.add("hidden");
      if (r.entry.mode === "ai") {
        labelXEl.textContent = r.entry.humanSide === "X" ? "You (X)" : "AI (X)";
        labelOEl.textContent = r.entry.humanSide === "O" ? "You (O)" : "AI (O)";
      } else {
        labelXEl.textContent = "Player X";
        labelOEl.textContent = "Player O";
      }
      renderRatings();
      return;
    }

    if (controlsSectionEl) controlsSectionEl.classList.remove("hidden");
    if (state.mode === "ai") {
      labelXEl.textContent = state.humanSymbol === "X" ? "You (X)" : "AI (X)";
      labelOEl.textContent = state.humanSymbol === "O" ? "You (O)" : "AI (O)";
      difficultyGroup.classList.remove("hidden");
      symbolGroup.classList.remove("hidden");
      if (engineLevelBadge) {
        engineLevelBadge.textContent =
          state.difficulty === "8" ? "Minimax • Unbeatable" : `Minimax • Lvl ${state.difficulty}`;
      }
      syncDifficultyLock();
    } else {
      labelXEl.textContent = "Player X";
      labelOEl.textContent = "Player O";
      difficultyGroup.classList.add("hidden");
      symbolGroup.classList.add("hidden");
    }
    renderRatings();
  }

  function renderScores() {
    scoreXEl.textContent = String(state.scores.X);
    scoreOEl.textContent = String(state.scores.O);
    scoreDrawEl.textContent = String(state.scores.draw);
  }

  function renderStatus(messageHtml) {
    if (messageHtml) {
      statusEl.innerHTML = messageHtml;
      return;
    }

    const markSpan = `<span class="mark-${state.currentTurn.toLowerCase()}">${state.currentTurn}</span>`;
    if (state.mode === "ai") {
      if (state.currentTurn === getAiSymbol()) {
        statusEl.innerHTML = `AI (${markSpan}) is thinking...`;
      } else {
        statusEl.innerHTML = `Your turn (${markSpan})`;
      }
    } else {
      statusEl.innerHTML = `Player ${markSpan}'s turn`;
    }
  }

  function renderBoard(winLine = []) {
    const r = state.replay;
    const board = r && r.frame ? r.frame.board : state.board;
    const activeWinLine = r && r.frame && Array.isArray(r.frame.winLine) ? r.frame.winLine : winLine;
    const hiSet = new Set(r && r.frame ? r.frame.highlightSquares : []);
    const canHumanAct =
      !r &&
      !state.isGameOver &&
      !state.isAiThinking &&
      (state.mode === "pvp" || state.currentTurn === state.humanSymbol);

    const tttTheme = Pieces ? Pieces.getPieceTheme("tic-tac-toe") : "classic";
    boardEl.dataset.turn = canHumanAct ? state.currentTurn : "";
    boardEl.dataset.pieceTheme = tttTheme;

    cells.forEach((cell, index) => {
      const value = board[index];
      const row = Math.floor(index / 3) + 1;
      const col = (index % 3) + 1;

      if (value && Pieces && typeof Pieces.renderTicTacToeMark === "function") {
        cell.innerHTML = Pieces.renderTicTacToeMark(value, tttTheme);
      } else {
        cell.textContent = value ?? "";
      }
      cell.classList.remove("x", "o", "win", "replay-last");
      if (value) {
        cell.classList.add(value.toLowerCase());
      }
      if (activeWinLine.includes(index)) {
        cell.classList.add("win");
      }
      if (r && hiSet.has(index)) {
        cell.classList.add("replay-last");
      }

      const isDisabled = !canHumanAct || value !== null;
      cell.disabled = false;
      cell.setAttribute("aria-disabled", String(isDisabled));
      cell.setAttribute(
        "aria-label",
        `Row ${row}, Column ${col}, ${value ? `marked ${value}` : "empty"}`
      );
    });

    resignBtn.disabled = Boolean(r) || state.isGameOver || state.moves.length === 0;
    syncDifficultyLock();
  }

  function finishRound(winResult) {
    state.isGameOver = true;
    state.isAiThinking = false;

    if (winResult) {
      const { winner, line } = winResult;
      state.winner = winner;
      state.winLine = [...line];
      state.endReason = "win";
      state.scores[winner] += 1;
      saveScores();
      renderScores();
      renderBoard(line);
      playWinSound();
      recordOutcomeIfNeeded();
      persistActiveGame();
      renderRatings();

      const markSpan = `<span class="mark-${winner.toLowerCase()}">${winner}</span>`;
      if (state.mode === "ai") {
        const text =
          winner === state.humanSymbol
            ? `You win (${markSpan})!`
            : `AI wins (${markSpan})!`;
        renderStatus(text);
      } else {
        renderStatus(`Player ${markSpan} wins!`);
      }
      return;
    }

    state.winner = null;
    state.winLine = [];
    state.endReason = "draw";
    state.scores.draw += 1;
    saveScores();
    renderScores();
    renderBoard();
    playDrawSound();
    recordOutcomeIfNeeded();
    persistActiveGame();
    renderRatings();
    renderStatus("It's a draw!");
  }

  function applyMove(index) {
    if (state.isGameOver || state.board[index] !== null) {
      return;
    }

    if (resignConfirm) resignConfirm.reset();
    const mark = state.currentTurn;
    state.board[index] = mark;
    state.moves.push({
      index,
      mark,
      notation: formatMoveNotation(index, mark),
    });

    const cell = cells[index];
    cell.classList.remove("placed");
    void cell.offsetWidth;
    cell.classList.add("placed");

    playMoveSound(mark);
    renderMoveHistory();

    const winResult = checkWinner(state.board);
    if (winResult) {
      finishRound(winResult);
      return;
    }

    if (isBoardFull(state.board)) {
      finishRound(null);
      return;
    }

    state.currentTurn = mark === "X" ? "O" : "X";
    persistActiveGame();
    scheduleAiTurnIfNeeded();
  }

  function scheduleAiTurnIfNeeded() {
    if (state.replay || state.mode !== "ai" || state.isGameOver || state.currentTurn !== getAiSymbol()) {
      state.isAiThinking = false;
      renderBoard();
      renderStatus();
      return;
    }

    state.isAiThinking = true;
    renderBoard();
    renderStatus();

    clearTimeout(state.aiTimerId);
    state.aiTimerId = setTimeout(() => {
      if (state.replay || state.isGameOver) {
        state.isAiThinking = false;
        return;
      }
      state.isAiThinking = false;
      const move = chooseAiMove(state.board, getAiSymbol(), state.difficulty);
      if (move !== null) {
        applyMove(move);
      }
    }, 320);
  }

  function resignRound() {
    if (state.isGameOver || state.moves.length === 0) {
      return;
    }

    clearTimeout(state.aiTimerId);
    state.isGameOver = true;
    state.isAiThinking = false;

    const loser = state.mode === "ai" ? state.humanSymbol : state.currentTurn;
    const winner = loser === "X" ? "O" : "X";
    state.winner = winner;
    state.winLine = [];
    state.endReason = "resignation";

    state.scores[winner] += 1;
    saveScores();
    renderScores();
    renderBoard();
    playResignSound();
    recordOutcomeIfNeeded();
    persistActiveGame();
    renderRatings();

    const winnerSpan = `<span class="mark-${winner.toLowerCase()}">${winner}</span>`;
    const loserSpan = `<span class="mark-${loser.toLowerCase()}">${loser}</span>`;
    if (state.mode === "ai") {
      renderStatus(`AI (${winnerSpan}) wins — you resigned!`);
    } else {
      renderStatus(`Player ${winnerSpan} wins — Player ${loserSpan} resigned!`);
    }
  }

  function exitReplayMode(restoreSaved = true) {
    if (!state.replay) return;
    if (state.replay.player) {
      state.replay.player.destroy();
    }
    state.replay = null;
    if (replayMountEl) {
      replayMountEl.innerHTML = "";
      replayMountEl.classList.add("hidden");
    }
    cells.forEach((cell) => cell.classList.remove("replay-last"));
    if (restoreSaved) {
      restoreSavedOrStartNew();
    }
  }

  function enterReplayMode(entry) {
    if (!Replay || !entry) return false;
    const timeline = Replay.buildReplayTimeline(entry);
    if (!timeline.ok || timeline.frames.length === 0) return false;

    if (resignConfirm) resignConfirm.reset();
    clearTimeout(state.aiTimerId);
    state.isAiThinking = false;
    if (state.replay && state.replay.player) {
      state.replay.player.destroy();
    }

    const replayState = {
      entry,
      timeline,
      player: null,
      bar: null,
      frame: timeline.frames[0],
      index: 0,
    };
    state.replay = replayState;

    const player = Replay.createReplayPlayer({
      timeline,
      initialIndex: 0,
      onFrame: (frame, idx, _max, isStepForward) => {
        replayState.frame = frame;
        replayState.index = idx;
        if (isStepForward) {
          const sq = frame.highlightSquares && frame.highlightSquares[0];
          const mark = sq !== undefined ? frame.board[sq] : null;
          playMoveSound(mark || "X");
        }
        updateLabels();
        renderBoard();
        renderMoveHistory();
        statusEl.textContent = entry.resultLabel || "Saved Game Replay";
      },
      onStateChange: (st) => {
        if (replayState.bar) replayState.bar.sync(st);
      },
    });
    replayState.player = player;
    replayState.bar = Replay.mountBoardReplayBar(replayMountEl, entry, player, () => {
      exitReplayMode(true);
    });

    player.emitCurrent();
    if (timeline.frames.length > 1) {
      player.play();
    }
    return true;
  }

  function startNewRound() {
    exitReplayMode(false);
    if (resignConfirm) resignConfirm.reset();
    clearTimeout(state.aiTimerId);
    state.board = Array(9).fill(null);
    state.currentTurn = "X";
    state.isGameOver = false;
    state.isAiThinking = false;
    state.moves = [];
    state.winLine = [];
    state.winner = null;
    state.endReason = null;
    state.startedAt = Date.now();
    state.recorded = false;
    state.lastRatingChange = null;

    cells.forEach((cell) => cell.classList.remove("placed", "win", "x", "o"));
    updateLabels();
    renderMoveHistory();
    persistActiveGame();
    scheduleAiTurnIfNeeded();
  }

  function syncSegmentedButtons(selector, dataKey, value) {
    document.querySelectorAll(selector).forEach((btn) => {
      const isActive = btn.dataset[dataKey] === value;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  function syncSoundButton() {
    soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
    soundToggleBtn.title = state.soundEnabled ? "Sound On" : "Sound Off";
    soundIconEl.innerHTML = state.soundEnabled
      ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
      : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  }

  function restoreSavedOrStartNew() {
    const saved = Storage ? Storage.getActiveGame(GAME_ID) : null;
    if (saved && !saved.isFinished && !saved.isGameOver && Array.isArray(saved.board) && saved.board.length === 9 && Array.isArray(saved.moves) && saved.moves.length > 0) {
      state.board = saved.board.slice();
      state.currentTurn = saved.currentTurn === "O" ? "O" : "X";
      state.mode = saved.mode === "pvp" ? "pvp" : "ai";
      state.difficulty = normalizeDifficulty(saved.difficulty);
      state.humanSymbol = saved.humanSymbol === "O" ? "O" : "X";
      state.isGameOver = Boolean(saved.isGameOver);
      state.moves = saved.moves.slice();
      state.winLine = Array.isArray(saved.winLine) ? saved.winLine : [];
      state.winner = saved.winner || null;
      state.endReason = saved.endReason || null;
      state.startedAt = Number.isFinite(saved.startedAt) ? saved.startedAt : Date.now();
      state.recorded = Boolean(saved.recorded);

      syncSegmentedButtons("[data-mode]", "mode", state.mode);
      syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
      syncSegmentedButtons("[data-symbol]", "symbol", state.humanSymbol);
      updateLabels();
      renderMoveHistory();

      if (state.isGameOver) {
        renderBoard(state.winLine);
        if (state.endReason === "resignation" && state.winner) {
          const loser = state.winner === "X" ? "O" : "X";
          const winnerSpan = `<span class="mark-${state.winner.toLowerCase()}">${state.winner}</span>`;
          const loserSpan = `<span class="mark-${loser.toLowerCase()}">${loser}</span>`;
          renderStatus(
            state.mode === "ai"
              ? `AI (${winnerSpan}) wins — you resigned!`
              : `Player ${winnerSpan} wins — Player ${loserSpan} resigned!`
          );
        } else if (state.winner) {
          const markSpan = `<span class="mark-${state.winner.toLowerCase()}">${state.winner}</span>`;
          renderStatus(
            state.mode === "ai"
              ? state.winner === state.humanSymbol
                ? `You win (${markSpan})!`
                : `AI wins (${markSpan})!`
              : `Player ${markSpan} wins!`
          );
        } else {
          renderStatus("It's a draw!");
        }
        return;
      }

      scheduleAiTurnIfNeeded();
      return;
    }

    startNewRound();
  }

  function bindSegmentedGroup(selector, dataKey, stateKey, onChange, isLocked) {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled || (isLocked && isLocked())) {
          return;
        }
        const value = btn.dataset[dataKey];
        if (state[stateKey] === value) {
          return;
        }
        state[stateKey] = value;
        buttons.forEach((other) => {
          const isActive = other === btn;
          other.classList.toggle("active", isActive);
          other.setAttribute("aria-pressed", String(isActive));
        });
        savePreferences();
        onChange();
      });
    });
  }

  cells.forEach((cell) => {
    cell.addEventListener("click", () => {
      if (state.replay || state.isAiThinking || state.isGameOver) {
        return;
      }
      if (state.mode === "ai" && state.currentTurn !== state.humanSymbol) {
        return;
      }
      const index = Number(cell.dataset.index);
      if (state.board[index] !== null) {
        return;
      }
      applyMove(index);
    });
  });

  if (BoardNav) {
    BoardNav.attachBoardKeyboardNav(boardEl, { getSize: () => 3 });
  } else {
    cells.forEach((cell) => {
      cell.addEventListener("keydown", (event) => {
        const index = Number(cell.dataset.index);
        const row = Math.floor(index / 3);
        const col = index % 3;
        let nextIndex = null;

        if (event.key === "ArrowRight") nextIndex = row * 3 + ((col + 1) % 3);
        else if (event.key === "ArrowLeft") nextIndex = row * 3 + ((col + 2) % 3);
        else if (event.key === "ArrowDown") nextIndex = ((row + 1) % 3) * 3 + col;
        else if (event.key === "ArrowUp") nextIndex = ((row + 2) % 3) * 3 + col;

        if (nextIndex !== null) {
          event.preventDefault();
          cells[nextIndex].focus();
        }
      });
    });
  }

  bindSegmentedGroup("[data-mode]", "mode", "mode", startNewRound);
  bindSegmentedGroup("[data-difficulty]", "difficulty", "difficulty", startNewRound, isDifficultyLocked);
  bindSegmentedGroup("[data-symbol]", "symbol", "humanSymbol", startNewRound);

  newRoundBtn.addEventListener("click", startNewRound);

  const resignConfirm = HistoryUI && typeof HistoryUI.createConfirmAction === "function"
    ? HistoryUI.createConfirmAction(resignBtn, {
        defaultLabel: "Resign",
        confirmLabel: "Confirm Resign?",
        onConfirm: resignRound,
      })
    : null;
  if (!resignConfirm) {
    resignBtn.addEventListener("click", resignRound);
  }

  const doResetScores = () => {
    state.scores = { X: 0, O: 0, draw: 0 };
    saveScores();
    renderScores();
    startNewRound();
  };
  const resetScoresConfirm = HistoryUI && typeof HistoryUI.createConfirmAction === "function"
    ? HistoryUI.createConfirmAction(resetScoresBtn, {
        defaultLabel: "Reset Scores",
        confirmLabel: "Confirm Reset?",
        onConfirm: doResetScores,
      })
    : null;
  if (!resetScoresConfirm) {
    resetScoresBtn.addEventListener("click", doResetScores);
  }

  soundToggleBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    savePreferences();
    syncSoundButton();
  });

  if (HistoryUI && typeof HistoryUI.bindSoundSync === "function") {
    HistoryUI.bindSoundSync((enabled) => {
      state.soundEnabled = enabled;
      syncSoundButton();
    });
  }

  if (statsBtn && HistoryUI) {
    statsBtn.addEventListener("click", () => {
      HistoryUI.openGameModal(GAME_ID, {
        initialTab: "stats",
        onReplayOnBoard: enterReplayMode,
        onUpdate: () => {
          state.scores = loadScores();
          const st = Storage ? Storage.getStats(GAME_ID) : null;
          if (!st || !st.rating || st.rating.games === 0) {
            state.lastRatingChange = null;
          }
          renderScores();
          renderRatings();
        },
      });
    });
  }

  syncSegmentedButtons("[data-mode]", "mode", state.mode);
  syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
  syncSegmentedButtons("[data-symbol]", "symbol", state.humanSymbol);
  syncSoundButton();
  renderScores();

  const replayParam = new URLSearchParams(window.location.search).get("replay");
  const replayEntry = replayParam && Storage
    ? Storage.getHistory(GAME_ID).find((e) => e.id === replayParam)
    : null;
  if (replayEntry && enterReplayMode(replayEntry)) {
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  } else {
    restoreSavedOrStartNew();
  }

  document.addEventListener("vaibhav:piece-theme-change", (e) => {
    if (!e.detail || e.detail.gameId === GAME_ID) renderBoard(state.winLine);
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    WINNING_LINES,
    checkWinner,
    getAvailableMoves,
    isBoardFull,
    chooseAiMove,
  };
}
