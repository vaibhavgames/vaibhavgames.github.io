(function () {
  "use strict";

  const Engine = window.DraughtsEngine;
  const Storage = window.VaibhavStorage || null;
  const HistoryUI = window.VaibhavHistoryUI || null;
  const Replay = window.VaibhavReplay || null;
  const GAME_ID = "draughts";

  const initialPrefs = Storage
    ? Storage.getPreferences(GAME_ID)
    : { variant: "english", mode: "ai", difficulty: "medium", humanColor: "b", soundEnabled: true };
  const initialVariant = initialPrefs.variant === "international" ? "international" : "english";

  function pieceSvg(color, isKing) {
    const isWhite = color === "w";
    const outer = isWhite ? "#f8fafc" : "#1e293b";
    const mid = isWhite ? "#e2e8f0" : "#334155";
    const rim = isWhite ? "#64748b" : "#94a3b8";
    const groove = isWhite ? "#cbd5e1" : "#0f172a";

    const crown = isKing
      ? `<path d="M13 28.5h19l2-10-5.8 4.2L22.5 14l-5.7 8.7L11 18.5l2 10z"
               fill="#fbbf24" stroke="#78350f" stroke-width="1.5" stroke-linejoin="round"/>
         <rect x="13" y="29.5" width="19" height="2.6" rx="1.2"
               fill="#f59e0b" stroke="#78350f" stroke-width="1.2"/>`
      : "";

    return `<svg viewBox="0 0 45 45" aria-hidden="true">
      <circle cx="22.5" cy="23.5" r="17" fill="rgba(2,6,23,0.45)"/>
      <circle cx="22.5" cy="22.5" r="17" fill="${outer}" stroke="${rim}" stroke-width="1.8"/>
      <circle cx="22.5" cy="22.5" r="13.2" fill="${mid}" stroke="${groove}" stroke-width="1.4"/>
      <circle cx="22.5" cy="22.5" r="9.4" fill="${outer}" stroke="${groove}" stroke-width="1.2"/>
      ${crown}
    </svg>`;
  }

  const state = {
    variant: initialVariant,
    game: Engine.createGame(initialVariant),
    mode: initialPrefs.mode === "pvp" ? "pvp" : "ai", // "ai" | "pvp"
    difficulty: ["easy", "medium", "hard"].includes(initialPrefs.difficulty) ? initialPrefs.difficulty : "medium",
    humanColor: initialPrefs.humanColor === "w" || initialPrefs.humanColor === "b"
      ? initialPrefs.humanColor
      : Engine.getVariantConfig(initialVariant).firstTurn,
    flipped: false,
    selectedSq: null,
    jumpState: null, // { currentSq, stepIndex, moves }
    isAiThinking: false,
    aiTimerId: null,
    soundEnabled: initialPrefs.soundEnabled !== false,
    audioCtx: null,
    dragFrom: null,
    startedAt: Date.now(),
    recorded: false,
    replay: null, // { entry, timeline, player, bar, frame, index }
  };

  const controlsSectionEl = document.querySelector(".controls");
  const replayMountEl = document.getElementById("replay-mount");

  const boardEl = document.getElementById("board");
  const statusEl = document.getElementById("status");
  const ruleHintEl = document.getElementById("rule-hint");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const topNameEl = document.getElementById("top-name");
  const bottomNameEl = document.getElementById("bottom-name");
  const topSwatchEl = document.getElementById("top-swatch");
  const bottomSwatchEl = document.getElementById("bottom-swatch");
  const topCapturedEl = document.getElementById("top-captured");
  const bottomCapturedEl = document.getElementById("bottom-captured");
  const difficultyGroup = document.getElementById("difficulty-group");
  const colorGroup = document.getElementById("color-group");
  const colorBtn1 = document.getElementById("color-btn-1");
  const colorBtn2 = document.getElementById("color-btn-2");
  const undoBtn = document.getElementById("undo-btn");
  const flipBtn = document.getElementById("flip-btn");
  const resignBtn = document.getElementById("resign-btn");
  const newGameBtn = document.getElementById("new-game-btn");
  const statsBtn = document.getElementById("stats-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundIconEl = document.getElementById("sound-icon");

  function savePreferences() {
    if (!Storage) return;
    Storage.savePreferences(GAME_ID, {
      variant: state.variant,
      mode: state.mode,
      difficulty: state.difficulty,
      humanColor: state.humanColor,
      soundEnabled: state.soundEnabled,
    });
  }

  function serializeGame(g) {
    return {
      variant: g.variant,
      board: g.board,
      turn: g.turn,
      status: g.status,
      winner: g.winner,
      endReason: g.endReason,
      noProgressPlies: g.noProgressPlies,
      history: g.history,
      undoStack: g.undoStack,
      captured: g.captured,
      positionCounts: Array.from(g.positionCounts.entries()),
    };
  }

  function deserializeGame(savedGame) {
    const variant = savedGame.variant === "international" ? "international" : "english";
    return {
      variant,
      config: Engine.getVariantConfig(variant),
      board: savedGame.board,
      turn: savedGame.turn,
      status: savedGame.status,
      winner: savedGame.winner,
      endReason: savedGame.endReason,
      noProgressPlies: Number.isFinite(savedGame.noProgressPlies) ? savedGame.noProgressPlies : 0,
      history: Array.isArray(savedGame.history) ? savedGame.history : [],
      undoStack: Array.isArray(savedGame.undoStack) ? savedGame.undoStack : [],
      captured: savedGame.captured || { w: [], b: [] },
      positionCounts: new Map(Array.isArray(savedGame.positionCounts) ? savedGame.positionCounts : []),
    };
  }

  function persistActiveGame() {
    if (!Storage || state.replay) return;
    const g = state.game;
    Storage.saveActiveGame(GAME_ID, {
      variant: state.variant,
      mode: state.mode,
      difficulty: state.difficulty,
      humanColor: state.humanColor,
      flipped: state.flipped,
      startedAt: state.startedAt,
      recorded: state.recorded,
      hasProgress: g.history.length > 0 && g.status === "playing",
      isFinished: g.status !== "playing",
      game: serializeGame(g),
      savedAt: Date.now(),
    });
  }

  function buildResultSummary(g) {
    if (g.status === "win") {
      const winnerLabel = colorName(g.winner);
      const loserLabel = colorName(g.winner === "w" ? "b" : "w");
      const reason =
        g.endReason === "resignation"
          ? `${loserLabel} resigned`
          : g.endReason === "no_moves"
            ? "no moves left"
            : "all pieces captured";
      if (state.mode === "ai") {
        const aiReason =
          g.endReason === "resignation"
            ? (g.winner === state.humanColor ? "AI resigned" : "you resigned")
            : reason;
        return g.winner === state.humanColor
          ? `You win (${winnerLabel}) — ${aiReason}`
          : `AI wins (${winnerLabel}) — ${aiReason}`;
      }
      return `${winnerLabel} wins — ${reason}`;
    }
    if (g.status === "draw_repetition") return "Draw by threefold repetition";
    if (g.status === "draw_no_progress") {
      return g.variant === "international" ? "Draw by 25-move king rule" : "Draw by 40-move rule";
    }
    return "Game finished";
  }

  function recordOutcomeIfNeeded() {
    const g = state.game;
    if (!Storage || state.recorded || g.status === "playing") return;
    state.recorded = true;

    let outcomeForUser = "draw";
    if (g.status === "win" && g.winner) {
      if (state.mode === "ai") {
        outcomeForUser = g.winner === state.humanColor ? "win" : "loss";
      } else {
        outcomeForUser = g.winner === g.config.firstTurn ? "p1_win" : "p2_win";
      }
    }

    Storage.recordCompletedGame(GAME_ID, {
      variant: g.variant,
      mode: state.mode,
      difficulty: state.mode === "ai" ? state.difficulty : null,
      humanSide: state.mode === "ai" ? state.humanColor : null,
      winnerSide: g.winner || null,
      firstPlayerSide: g.config.firstTurn,
      outcomeForUser,
      endReason: g.endReason || g.status,
      resultLabel: buildResultSummary(g),
      moveCount: g.history.length,
      moves: g.history.map((h) => h.notation),
      finalBoard: {
        size: g.config.size,
        cells: g.board.map((p) => (p ? p.color + (p.king ? "K" : "M") : null)),
      },
      startedAt: state.startedAt,
      endedAt: Date.now(),
    });
  }

  function colorName(color) {
    return color === "w" ? "White" : "Black";
  }

  function getAiColor() {
    return state.humanColor === "w" ? "b" : "w";
  }

  function canHumanAct() {
    if (state.replay || state.game.status !== "playing" || state.isAiThinking) {
      return false;
    }
    if (state.mode === "ai" && state.game.turn !== state.humanColor) {
      return false;
    }
    return true;
  }

  function playTone(freq, duration, type = "sine", delay = 0) {
    if (!state.soundEnabled) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!state.audioCtx) state.audioCtx = new AudioCtx();
    if (state.audioCtx.state === "suspended") {
      state.audioCtx.resume().catch(() => {});
    }

    const start = state.audioCtx.currentTime + delay;
    const osc = state.audioCtx.createOscillator();
    const gain = state.audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.08, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(state.audioCtx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  function playSoundForMove(entry) {
    if (state.game.status === "win") {
      playTone(523.25, 0.12, "sine", 0);
      playTone(659.25, 0.12, "sine", 0.1);
      playTone(783.99, 0.24, "sine", 0.2);
      return;
    }
    if (state.game.status !== "playing") {
      playTone(349.23, 0.14, "sine", 0);
      playTone(293.66, 0.2, "sine", 0.12);
      return;
    }
    if (entry.move.promotes) {
      playTone(493.88, 0.09, "sine", 0);
      playTone(659.25, 0.14, "sine", 0.08);
      return;
    }
    if (entry.move.captures.length > 0) {
      playTone(260, 0.08, "triangle", 0);
      playTone(210, 0.1, "triangle", 0.06);
      return;
    }
    playTone(380, 0.06, "sine", 0);
  }

  function clearSelection() {
    state.selectedSq = null;
    state.jumpState = null;
  }

  function updateColorPickerLabels() {
    const first = state.game.config.firstTurn;
    const second = first === "w" ? "b" : "w";

    colorBtn1.dataset.color = first;
    colorBtn1.textContent = `${colorName(first)} (1st)`;
    colorBtn2.dataset.color = second;
    colorBtn2.textContent = `${colorName(second)} (2nd)`;

    const btns = [colorBtn1, colorBtn2];
    btns.forEach((btn) => {
      const active = btn.dataset.color === state.humanColor;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function renderPlayersAndCaptured() {
    const r = state.replay;
    const cfg = r
      ? Engine.getVariantConfig(r.entry.variant === "international" ? "international" : "english")
      : state.game.config;
    const mode = r ? r.entry.mode : state.mode;
    const humanColor = r ? r.entry.humanSide : state.humanColor;
    const captured = r && r.frame && r.frame.captured ? r.frame.captured : state.game.captured;

    const first = cfg.firstTurn;
    const second = first === "w" ? "b" : "w";
    const topColor = state.flipped ? first : second;
    const bottomColor = state.flipped ? second : first;

    const labelFor = (color) => {
      const name = colorName(color);
      if (mode === "ai") {
        return color === humanColor ? `You (${name})` : `AI (${name})`;
      }
      return `Player (${name})`;
    };

    topNameEl.textContent = labelFor(topColor);
    bottomNameEl.textContent = labelFor(bottomColor);
    topSwatchEl.className = `player-swatch ${topColor === "w" ? "swatch-white" : "swatch-black"}`;
    bottomSwatchEl.className = `player-swatch ${bottomColor === "w" ? "swatch-white" : "swatch-black"}`;

    const wLen = captured.w.length;
    const bLen = captured.b.length;

    const renderCap = (el, sideColor) => {
      const pieces = [...captured[sideColor]].sort(
        (a, b) => (b.king ? 1 : 0) - (a.king ? 1 : 0)
      );
      const adv = sideColor === "w" ? wLen - bLen : bLen - wLen;

      el.innerHTML = pieces
        .map((p) => `<span class="captured-piece">${pieceSvg(p.color, p.king)}</span>`)
        .join("");
      if (adv > 0) {
        el.innerHTML += `<span class="adv-badge">+${adv}</span>`;
      }
    };

    renderCap(topCapturedEl, topColor);
    renderCap(bottomCapturedEl, bottomColor);
  }

  function renderStatus() {
    if (state.replay) {
      statusEl.classList.remove("status-win", "status-draw");
      statusEl.textContent = state.replay.entry.resultLabel || "Saved Game Replay";
      return;
    }

    const g = state.game;
    statusEl.classList.remove("status-win", "status-draw");

    if (g.status === "win") {
      const winnerLabel = colorName(g.winner);
      const loserLabel = colorName(g.winner === "w" ? "b" : "w");
      const reason =
        g.endReason === "resignation"
          ? `${loserLabel} resigned`
          : g.endReason === "no_moves"
            ? "no moves left"
            : "all pieces captured";
      statusEl.classList.add("status-win");
      if (state.mode === "ai") {
        const aiReason =
          g.endReason === "resignation"
            ? (g.winner === state.humanColor ? "AI resigned" : "you resigned")
            : reason;
        statusEl.textContent =
          g.winner === state.humanColor
            ? `You win (${winnerLabel}) — ${aiReason}!`
            : `AI wins (${winnerLabel}) — ${aiReason}!`;
      } else {
        statusEl.textContent = `${winnerLabel} wins — ${reason}!`;
      }
      return;
    }

    if (g.status === "draw_repetition") {
      statusEl.classList.add("status-draw");
      statusEl.textContent = "Draw by threefold repetition";
      return;
    }

    if (g.status === "draw_no_progress") {
      statusEl.classList.add("status-draw");
      statusEl.textContent =
        g.variant === "international"
          ? "Draw by 25-move king rule"
          : "Draw by 40-move rule";
      return;
    }

    const turnName = colorName(g.turn);
    if (state.mode === "ai" && g.turn === getAiColor()) {
      statusEl.textContent = `AI (${turnName}) is thinking...`;
    } else {
      statusEl.textContent = `${turnName} to move`;
    }
  }

  function renderRuleHint() {
    if (!canHumanAct()) {
      ruleHintEl.classList.add("hidden");
      ruleHintEl.textContent = "";
      return;
    }

    if (state.jumpState) {
      ruleHintEl.classList.remove("hidden");
      ruleHintEl.textContent = "Multi-jump active — continue capturing (or press Esc / Undo to cancel)";
      return;
    }

    if (Engine.hasMandatoryCapture(state.game)) {
      ruleHintEl.classList.remove("hidden");
      ruleHintEl.textContent = state.game.config.majorityCapture
        ? "Capture mandatory — must take maximum pieces"
        : "Capture mandatory — jump an opponent piece";
      return;
    }

    ruleHintEl.classList.add("hidden");
    ruleHintEl.textContent = "";
  }

  function renderHistory() {
    if (state.replay) {
      const moves = Array.isArray(state.replay.entry.moves) ? state.replay.entry.moves : [];
      const activeIdx = state.replay.index;
      moveCountEl.textContent = `${moves.length} ${moves.length === 1 ? "move" : "moves"}`;

      if (moves.length === 0) {
        moveListEl.innerHTML = `<li class="move-empty">No moves recorded</li>`;
        return;
      }

      const rows = [];
      for (let i = 0; i < moves.length; i += 2) {
        const moveNum = Math.floor(i / 2) + 1;
        const m1 = moves[i]
          ? `<button type="button" class="replay-move-btn${activeIdx === i + 1 ? " active" : ""}" data-replay-ply="${i + 1}">${moves[i]}</button>`
          : `<span class="move-san"></span>`;
        const m2 = moves[i + 1]
          ? `<button type="button" class="replay-move-btn${activeIdx === i + 2 ? " active" : ""}" data-replay-ply="${i + 2}">${moves[i + 1]}</button>`
          : `<span class="move-san"></span>`;
        rows.push(`<li class="move-row"><span class="move-num">${moveNum}.</span>${m1}${m2}</li>`);
      }
      moveListEl.innerHTML = rows.join("");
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

    const hist = state.game.history;
    moveCountEl.textContent = `${hist.length} ${hist.length === 1 ? "move" : "moves"}`;

    if (hist.length === 0) {
      moveListEl.innerHTML = `<li class="move-empty">No moves yet</li>`;
      return;
    }

    const rows = [];
    for (let i = 0; i < hist.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const m1 = hist[i]?.notation || "";
      const m2 = hist[i + 1]?.notation || "";
      rows.push(
        `<li class="move-row"><span class="move-num">${moveNum}.</span><span class="move-san">${m1}</span><span class="move-san">${m2}</span></li>`
      );
    }
    moveListEl.innerHTML = rows.join("");
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function getActiveTargetSquares() {
    if (state.jumpState) {
      const { stepIndex, moves } = state.jumpState;
      return new Set(moves.map((m) => m.path[stepIndex]));
    }
    if (state.selectedSq !== null) {
      const moves = Engine.getLegalMoves(state.game, state.selectedSq);
      return new Set(moves.map((m) => m.path[1]));
    }
    return new Set();
  }

  function renderBoard() {
    const r = state.replay;
    const g = state.game;
    const cfg = r
      ? Engine.getVariantConfig(r.entry.variant === "international" ? "international" : "english")
      : g.config;
    const board = r && r.frame && r.frame.fullBoard ? r.frame.fullBoard : g.board;
    const size = cfg.size;
    boardEl.classList.toggle("size-10", size === 10);

    const hiSet = new Set(r && r.frame ? r.frame.highlightSquares : []);
    const lastEntry = !r ? (g.history[g.history.length - 1] || null) : null;
    const lastFrom = lastEntry ? lastEntry.move.from : -1;
    const lastTo = lastEntry ? lastEntry.move.to : -1;

    const humanTurn = canHumanAct();
    const allLegal = humanTurn ? Engine.getLegalMoves(g) : [];
    const mustCapture = allLegal.length > 0 && allLegal[0].captures.length > 0;
    const movableSources = new Set(allLegal.map((m) => m.from));
    const legalTargets = getActiveTargetSquares();

    const pendingOriginSq = state.jumpState ? state.jumpState.moves[0].from : -1;
    const pendingLandSq = state.jumpState ? state.jumpState.currentSq : -1;
    const pendingCaptured = new Set();
    if (state.jumpState) {
      const sample = state.jumpState.moves[0];
      for (let i = 0; i < state.jumpState.stepIndex - 1; i += 1) {
        pendingCaptured.add(sample.captures[i]);
      }
    }

    boardEl.innerHTML = "";

    for (let visualRow = 0; visualRow < size; visualRow += 1) {
      for (let visualCol = 0; visualCol < size; visualCol += 1) {
        const row = state.flipped ? size - 1 - visualRow : visualRow;
        const col = state.flipped ? size - 1 - visualCol : visualCol;
        const sq = Engine.coordsToSquare(row, col, size);
        const dark = Engine.isDarkSquare(row, col);

        let piece = board[sq];
        if (!r && state.jumpState) {
          if (sq === pendingOriginSq) {
            piece = null;
          } else if (sq === pendingLandSq) {
            piece = board[pendingOriginSq];
          }
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `square ${dark ? "dark" : "light"}`;
        btn.dataset.square = String(sq);

        const numLabel = dark ? `Square ${Engine.squareNumber(sq)}` : "Light square";
        const pieceLabel = piece
          ? `${colorName(piece.color)} ${piece.king ? "king" : "piece"}`
          : "empty";
        btn.setAttribute("aria-label", `${numLabel}, ${pieceLabel}`);

        if (sq === state.selectedSq) {
          btn.classList.add("selected");
        } else if (r ? hiSet.has(sq) : (!state.jumpState && (sq === lastFrom || sq === lastTo))) {
          btn.classList.add("last-move");
        }

        if (legalTargets.has(sq)) {
          const isJumpTarget = mustCapture || Boolean(state.jumpState);
          btn.classList.add(isJumpTarget ? "legal-jump" : "legal-empty");
        }

        if (dark) {
          const numSpan = document.createElement("span");
          numSpan.className = "coord-num";
          numSpan.textContent = String(Engine.squareNumber(sq));
          btn.appendChild(numSpan);
        }

        if (piece) {
          const pieceWrap = document.createElement("div");
          const isPendingCaptured = pendingCaptured.has(sq);
          const movable =
            humanTurn &&
            !isPendingCaptured &&
            (state.jumpState ? sq === pendingLandSq : movableSources.has(sq));

          const classes = ["piece"];
          if (movable) classes.push("movable");
          if (movable && mustCapture && !state.jumpState) classes.push("must-capture");
          if (isPendingCaptured) classes.push("captured-pending");
          pieceWrap.className = classes.join(" ");

          pieceWrap.innerHTML = pieceSvg(piece.color, piece.king);

          if (movable) {
            pieceWrap.draggable = true;
            pieceWrap.addEventListener("dragstart", (e) => {
              state.dragFrom = sq;
              if (!state.jumpState && state.selectedSq !== sq) {
                state.selectedSq = sq;
                // Update highlights without destroying the dragged DOM element mid-dragstart.
                updateTargetHighlights();
              }
              if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(sq));
              }
            });
            pieceWrap.addEventListener("dragend", () => {
              state.dragFrom = null;
            });
          }

          btn.appendChild(pieceWrap);
        }

        btn.addEventListener("click", () => onSquareClick(sq));
        btn.addEventListener("dragover", (e) => {
          if (state.dragFrom !== null) {
            e.preventDefault();
          }
        });
        btn.addEventListener("drop", (e) => {
          e.preventDefault();
          if (state.dragFrom !== null) {
            const fromSq = state.dragFrom;
            state.dragFrom = null;
            if (fromSq !== sq) {
              advanceStep(fromSq, sq);
            }
          }
        });

        boardEl.appendChild(btn);
      }
    }
  }

  function updateTargetHighlights() {
    const legalTargets = getActiveTargetSquares();
    const g = state.game;
    const mustCapture = Engine.hasMandatoryCapture(g);
    const lastEntry = g.history[g.history.length - 1] || null;
    const lastFrom = lastEntry ? lastEntry.move.from : -1;
    const lastTo = lastEntry ? lastEntry.move.to : -1;

    boardEl.querySelectorAll(".square").forEach((btn) => {
      const sq = Number(btn.dataset.square);
      btn.classList.remove("selected", "last-move", "legal-empty", "legal-jump");
      if (sq === state.selectedSq) {
        btn.classList.add("selected");
      } else if (!state.jumpState && (sq === lastFrom || sq === lastTo)) {
        btn.classList.add("last-move");
      }
      if (legalTargets.has(sq)) {
        btn.classList.add(mustCapture || state.jumpState ? "legal-jump" : "legal-empty");
      }
    });
  }

  function renderControls() {
    if (state.replay) {
      if (controlsSectionEl) controlsSectionEl.classList.add("hidden");
      undoBtn.disabled = true;
      resignBtn.disabled = true;
      return;
    }

    if (controlsSectionEl) controlsSectionEl.classList.remove("hidden");
    if (state.mode === "ai") {
      difficultyGroup.classList.remove("hidden");
      colorGroup.classList.remove("hidden");
    } else {
      difficultyGroup.classList.add("hidden");
      colorGroup.classList.add("hidden");
    }

    const canUndo =
      !state.isAiThinking &&
      state.game.endReason !== "resignation" &&
      (state.jumpState !== null || state.game.history.length > 0);
    undoBtn.disabled = !canUndo;
    resignBtn.disabled = state.game.status !== "playing";
  }

  function renderAll() {
    renderBoard();
    renderPlayersAndCaptured();
    renderStatus();
    renderRuleHint();
    renderHistory();
    renderControls();
  }

  function executeMove(move) {
    clearSelection();
    const entry = Engine.makeMove(state.game, move, true);
    playSoundForMove(entry);
    recordOutcomeIfNeeded();
    persistActiveGame();
    renderAll();
    scheduleAiIfNeeded();
  }

  function advanceStep(fromSq, toSq) {
    let stepIndex;
    let candidates;

    if (state.jumpState) {
      if (fromSq !== state.jumpState.currentSq) return false;
      stepIndex = state.jumpState.stepIndex;
      candidates = state.jumpState.moves.filter((m) => m.path[stepIndex] === toSq);
    } else {
      stepIndex = 1;
      candidates = Engine.getLegalMoves(state.game, fromSq).filter(
        (m) => m.path[1] === toSq
      );
    }

    if (candidates.length === 0) return false;

    if (candidates.length === 1 && candidates[0].path.length === stepIndex + 1) {
      executeMove(candidates[0]);
      return true;
    }

    state.jumpState = {
      currentSq: toSq,
      stepIndex: stepIndex + 1,
      moves: candidates,
    };
    state.selectedSq = toSq;
    playTone(270, 0.07, "triangle", 0);
    renderBoard();
    renderRuleHint();
    renderControls();
    return true;
  }

  function onSquareClick(sq) {
    if (!canHumanAct()) return;

    if (state.jumpState) {
      advanceStep(state.jumpState.currentSq, sq);
      return;
    }

    if (state.selectedSq !== null) {
      if (state.selectedSq === sq) {
        clearSelection();
        renderBoard();
        return;
      }

      if (advanceStep(state.selectedSq, sq)) {
        return;
      }
    }

    const legalFromSq = Engine.getLegalMoves(state.game, sq);
    if (legalFromSq.length > 0) {
      state.selectedSq = sq;
      renderBoard();
    } else if (state.selectedSq !== null) {
      clearSelection();
      renderBoard();
    }
  }

  function scheduleAiIfNeeded() {
    if (
      state.mode !== "ai" ||
      state.game.status !== "playing" ||
      state.game.turn !== getAiColor()
    ) {
      state.isAiThinking = false;
      renderControls();
      return;
    }

    state.isAiThinking = true;
    renderStatus();
    renderRuleHint();
    renderControls();

    clearTimeout(state.aiTimerId);
    state.aiTimerId = setTimeout(() => {
      state.isAiThinking = false;
      const move = Engine.chooseAiMove(state.game, state.difficulty);
      if (move) {
        executeMove(move);
      } else {
        renderAll();
      }
    }, 240);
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
    if (restoreSaved) {
      restoreSavedOrStartNew();
    }
  }

  function enterReplayMode(entry) {
    if (!Replay || !entry) return false;
    const timeline = Replay.buildReplayTimeline(entry);
    if (!timeline.ok || timeline.frames.length === 0) return false;

    clearTimeout(state.aiTimerId);
    state.isAiThinking = false;
    clearSelection();
    if (state.replay && state.replay.player) {
      state.replay.player.destroy();
    }

    const cfg = Engine.getVariantConfig(entry.variant === "international" ? "international" : "english");
    if (entry.mode === "ai" && entry.humanSide) {
      state.flipped = entry.humanSide !== cfg.firstTurn;
    } else {
      state.flipped = false;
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
          playTone(390, 0.06, "sine", 0);
        }
        renderAll();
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

  function startNewGame() {
    exitReplayMode(false);
    clearTimeout(state.aiTimerId);
    state.isAiThinking = false;
    clearSelection();
    state.game = Engine.createGame(state.variant);
    updateColorPickerLabels();
    state.flipped = state.mode === "ai" && state.humanColor !== state.game.config.firstTurn;
    state.startedAt = Date.now();
    state.recorded = false;
    persistActiveGame();
    renderAll();
    scheduleAiIfNeeded();
  }

  function syncSegmentedButtons(selector, dataKey, value) {
    document.querySelectorAll(selector).forEach((btn) => {
      const active = btn.dataset[dataKey] === value;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function syncSoundButton() {
    soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
    soundToggleBtn.title = state.soundEnabled ? "Sound On" : "Sound Off";
    soundIconEl.textContent = state.soundEnabled ? "🔊" : "🔇";
  }

  function restoreSavedOrStartNew() {
    const saved = Storage ? Storage.getActiveGame(GAME_ID) : null;
    if (
      saved &&
      saved.game &&
      Array.isArray(saved.game.board) &&
      Array.isArray(saved.game.history) &&
      saved.game.history.length > 0
    ) {
      state.variant = saved.variant === "international" ? "international" : "english";
      state.mode = saved.mode === "pvp" ? "pvp" : "ai";
      state.difficulty = ["easy", "medium", "hard"].includes(saved.difficulty) ? saved.difficulty : "medium";
      state.humanColor = saved.humanColor === "w" || saved.humanColor === "b"
        ? saved.humanColor
        : Engine.getVariantConfig(state.variant).firstTurn;
      state.flipped = Boolean(saved.flipped);
      state.startedAt = Number.isFinite(saved.startedAt) ? saved.startedAt : Date.now();
      state.recorded = Boolean(saved.recorded);
      state.game = deserializeGame(saved.game);

      syncSegmentedButtons("[data-variant]", "variant", state.variant);
      syncSegmentedButtons("[data-mode]", "mode", state.mode);
      syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
      updateColorPickerLabels();
      renderAll();
      scheduleAiIfNeeded();
      return;
    }

    startNewGame();
  }

  function cancelJumpOrUndo() {
    if (state.isAiThinking || state.game.endReason === "resignation") return;

    if (state.jumpState) {
      clearSelection();
      renderAll();
      return;
    }

    if (state.game.history.length === 0) return;
    clearSelection();

    if (state.mode === "ai") {
      Engine.undoMove(state.game, true);
      if (state.game.turn !== state.humanColor && state.game.history.length > 0) {
        Engine.undoMove(state.game, true);
      }
    } else {
      Engine.undoMove(state.game, true);
    }

    persistActiveGame();
    renderAll();
    scheduleAiIfNeeded();
  }

  function bindSegmented(selector, dataKey, stateKey, onChange) {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const value = btn.dataset[dataKey];
        if (state[stateKey] === value) return;
        state[stateKey] = value;
        buttons.forEach((other) => {
          const active = other === btn;
          other.classList.toggle("active", active);
          other.setAttribute("aria-pressed", String(active));
        });
        onChange();
        savePreferences();
      });
    });
  }

  bindSegmented("[data-variant]", "variant", "variant", () => {
    state.humanColor = Engine.getVariantConfig(state.variant).firstTurn;
    startNewGame();
  });
  bindSegmented("[data-mode]", "mode", "mode", startNewGame);
  bindSegmented("[data-difficulty]", "difficulty", "difficulty", () => {
    if (state.game.history.length === 0) {
      scheduleAiIfNeeded();
    }
  });
  bindSegmented("[data-color]", "color", "humanColor", startNewGame);

  undoBtn.addEventListener("click", cancelJumpOrUndo);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.jumpState) {
      cancelJumpOrUndo();
    }
  });

  flipBtn.addEventListener("click", () => {
    state.flipped = !state.flipped;
    persistActiveGame();
    renderAll();
  });

  resignBtn.addEventListener("click", () => {
    if (state.game.status !== "playing") return;
    clearTimeout(state.aiTimerId);
    state.isAiThinking = false;
    clearSelection();

    const loser = state.mode === "ai" ? state.humanColor : state.game.turn;
    if (Engine.resignGame(state.game, loser)) {
      playTone(349.23, 0.14, "sine", 0);
      playTone(293.66, 0.2, "sine", 0.12);
      recordOutcomeIfNeeded();
      persistActiveGame();
      renderAll();
    }
  });

  newGameBtn.addEventListener("click", startNewGame);

  soundToggleBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    savePreferences();
    syncSoundButton();
  });

  if (statsBtn && HistoryUI) {
    statsBtn.addEventListener("click", () => {
      HistoryUI.openGameModal(GAME_ID, {
        initialTab: "stats",
        onReplayOnBoard: enterReplayMode,
      });
    });
  }

  syncSegmentedButtons("[data-variant]", "variant", state.variant);
  syncSegmentedButtons("[data-mode]", "mode", state.mode);
  syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
  syncSoundButton();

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
})();
