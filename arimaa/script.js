(function () {
  "use strict";

  const Engine = window.ArimaaEngine;
  const Storage = window.VaibhavStorage || null;
  const Glicko2 = window.VaibhavGlicko2 || null;
  const HistoryUI = window.VaibhavHistoryUI || null;
  const Replay = window.VaibhavReplay || null;
  const BoardNav = window.VaibhavBoardNav || null;
  const BoardDrag = window.VaibhavBoardDrag || null;
  const GAME_ID = "arimaa";

  function normalizeDifficulty(val) {
    if (Storage && typeof Storage.normalizeDifficulty === "function") {
      return Storage.normalizeDifficulty(val, "4");
    }
    const s = String(val ?? "4");
    if (["1", "2", "3", "4", "5", "6", "7", "8"].includes(s)) return s;
    if (s === "easy") return "2";
    if (s === "medium") return "4";
    if (s === "hard") return "7";
    return "4";
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const initialPrefs = Storage
    ? Storage.getPreferences(GAME_ID)
    : { mode: "ai", difficulty: "4", humanColor: "g", soundEnabled: true };

  // Clean animal silhouettes (viewBox 0 0 32 32) using currentColor
  function pieceIconSvg(type) {
    const icons = {
      // Elephant: large ears, curved trunk
      E: `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M8 9c-3 0-5 3-5 6.5S5 21 7.5 21c1 0 1.5-.5 1.5-1.5V12c0-1.5-.2-3-1-3zm16 0c-.8 0-1 1.5-1 3v7.5c0 1 .5 1.5 1.5 1.5C27 21 29 19 29 15.5S27 9 24 9z"/>
            <path d="M10 10c0-3 2.5-5 6-5s6 2 6 5v7c0 2.5-1.5 4.5-3.5 5.2v4.3c0 1.6-1.2 2.5-2.5 2.5-1.5 0-2.5-1-2.5-2.5 0-.8.5-1.2 1.1-1.2s.9.4.9.9c0 .4.2.7.5.7s.5-.3.5-.8v-3.9C11.5 21.5 10 19.5 10 17v-7z"/>
          </svg>`,
      // Camel: double hump silhouette
      M: `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M5 24v-7c0-2 1.2-3.5 2.5-3.5.8 0 1.5.5 2.2 1.5.9-2.8 2.3-4.5 4.3-4.5 1.5 0 2.5 1.2 3.2 2.8.8-1.5 2-2.3 3.3-2.3 2 0 3.2 1.5 3.7 3.8l1.6-3.8c.4-1 1.3-1.5 2.2-1.5 1.2 0 2 .9 2 2 0 1-.6 1.8-1.6 2.1l-1.9 5.9V24h-2.5v-4.5h-2.5V24H18v-4.5h-4.5V24H11v-4.5H7.5V24H5z"/>
          </svg>`,
      // Horse: knight-style head
      H: `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M18 5l2 3.2c3.8 1.3 6 4.8 6 9.8v8H8v-3c0-3.5 2.5-5.5 5.2-6.8l1.3-.7-2.2-1.8c-1.8.8-3.8.5-4.8-.7-.6-.7-.4-1.8.4-2.4L13 7.5 14.5 5h3.5z"/>
          </svg>`,
      // Dog: side-profile hound head with floppy ear and sturdy muzzle
      D: `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M10.8 8.5C11.4 6 14 5 16.5 5.6c2 .5 3.3 2 3.8 4.4l.4 1 5 .3c1.6.1 2.5 1.2 2.5 2.7 0 2-1.4 3.5-3.6 3.6l-4.6.2c-.8 1.5-1.4 3.4-1.4 6.2 0 1-.4 1.8-1.2 1.8H8.6c-.7 0-1.1-.6-.9-1.4.4-1.5 1.2-2.6 2.3-3.4.9-2.2 1.2-4.8 1-8.2 0-1.7-.1-3.1-.2-4.3z"/>
            <path d="M9.1 9.4C6.4 10.2 4.5 13 4.3 16.6c-.2 2.9 1 5 2.7 5.2 1.5.2 2.6-1.4 2.7-4.3.1-3-.1-5.8-.6-8.1z"/>
          </svg>`,
      // Cat: sitting cat silhouette with sharp ears and curved tail
      C: `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M7.5 4l2.7 3c.6-.2 1.2-.2 1.8 0L14.7 4l.6 4.5c.4.7.6 1.4.6 2.1 0 1.3-.6 2.4-1.6 3.1 1.7 2.4 2.6 5.6 2.7 9.3h3.4c1.6 0 2.6-1.2 2.7-3 .1-1.4-.4-2.5-1.4-3.3-.6-.5-.7-1.4-.1-2 .6-.6 1.5-.6 2.1 0 1.6 1.4 2.4 3.3 2.3 5.6-.2 3.3-2.3 5.5-5.5 5.5H17c0 .5-.2 1.2-.7 1.2H7.8c-.7 0-1.1-.6-1-1.4.3-4 .8-8 1.4-11.5C7 13.3 6.3 12 6.3 10.6c0-.8.2-1.5.6-2.1L7.5 4z"/>
          </svg>`,
      // Rabbit: tall upright ears
      R: `<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M11.5 4c1.6 0 2.7 2.8 2.9 7.2.5-.1 1-.2 1.6-.2s1.1.1 1.6.2C17.8 6.8 18.9 4 20.5 4c1.5 0 2.5 2.3 2.5 5.6 0 2.2-.6 4-1.5 5 1.5 1.3 2.5 3.2 2.5 5.4 0 4-3.6 7-8 7s-8-3-8-7c0-2.2 1-4.1 2.5-5.4-.9-1-1.5-2.8-1.5-5C9 6.3 10 4 11.5 4z"/>
          </svg>`,
    };
    return icons[type] || "";
  }

  const state = {
    game: Engine.createGame(false),
    mode: initialPrefs.mode === "pvp" ? "pvp" : "ai", // "ai" | "pvp"
    difficulty: normalizeDifficulty(initialPrefs.difficulty),
    humanColor: initialPrefs.humanColor === "s" ? "s" : "g", // "g" | "s"
    flipped: false,
    setupSelectedSq: null,
    selectedSq: null,
    pushSourceSq: null,
    pushEnemySq: null,
    isAiThinking: false,
    isEngineLoading: false,
    aiTimerIds: [],
    soundEnabled: initialPrefs.soundEnabled !== false,
    audioCtx: null,
    startedAt: Date.now(),
    recorded: false,
    lastRatingChange: null,
    replay: null,
  };

  const controlsSectionEl = document.querySelector(".controls");
  const replayMountEl = document.getElementById("replay-mount");

  const boardEl = document.getElementById("board");
  const boardRanksEl = document.getElementById("board-ranks");
  const boardFilesEl = document.getElementById("board-files");
  const statusEl = document.getElementById("status");
  const stepsBarEl = document.getElementById("steps-bar");
  const stepPipsEl = document.getElementById("step-pips");
  const stepsCountEl = document.getElementById("steps-count");
  const setupPanelEl = document.getElementById("setup-panel");
  const turnActionsEl = document.getElementById("turn-actions");
  const stdSetupBtn = document.getElementById("std-setup-btn");
  const randSetupBtn = document.getElementById("rand-setup-btn");
  const confirmSetupBtn = document.getElementById("confirm-setup-btn");
  const undoStepBtn = document.getElementById("undo-step-btn");
  const endTurnBtn = document.getElementById("end-turn-btn");
  const moveListEl = document.getElementById("move-list");
  const turnCountEl = document.getElementById("turn-count");
  const copyLogBtn = document.getElementById("copy-log-btn");
  const topNameEl = document.getElementById("top-name");
  const bottomNameEl = document.getElementById("bottom-name");
  const topSwatchEl = document.getElementById("top-swatch");
  const bottomSwatchEl = document.getElementById("bottom-swatch");
  const topCapturedEl = document.getElementById("top-captured");
  const bottomCapturedEl = document.getElementById("bottom-captured");
  const topRatingEl = document.getElementById("top-rating");
  const bottomRatingEl = document.getElementById("bottom-rating");
  const playerRatingChip = document.getElementById("player-rating-chip");
  const engineRatingChip = document.getElementById("engine-rating-chip");
  const difficultyGroup = document.getElementById("difficulty-group");
  const difficultyLockNote = document.getElementById("difficulty-lock-note");
  const engineLevelBadge = document.getElementById("engine-level-badge");
  const difficultyButtons = Array.from(document.querySelectorAll("[data-difficulty]"));
  const colorGroup = document.getElementById("color-group");
  const flipBtn = document.getElementById("flip-btn");
  const resignBtn = document.getElementById("resign-btn");
  const newGameBtn = document.getElementById("new-game-btn");
  const statsBtn = document.getElementById("stats-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundIconEl = document.getElementById("sound-icon");

  function savePreferences() {
    if (!Storage) return;
    Storage.savePreferences(GAME_ID, {
      mode: state.mode,
      difficulty: state.difficulty,
      humanColor: state.humanColor,
      soundEnabled: state.soundEnabled,
    });
  }

  function persistActiveGame() {
    if (!Storage || state.replay) return;
    const g = state.game;
    const hasProgress =
      g.status === "playing" &&
      ((g.phase === "playing" && (g.turnHistory.length > 0 || g.turnSteps.length > 0)) ||
        (g.phase === "setup" && g.setupTurn === "s"));

    Storage.saveActiveGame(GAME_ID, {
      mode: state.mode,
      difficulty: state.difficulty,
      humanColor: state.humanColor,
      flipped: state.flipped,
      startedAt: state.startedAt,
      recorded: state.recorded,
      hasProgress,
      isFinished: g.status !== "playing",
      game: g,
      savedAt: Date.now(),
    });
  }

  function buildResultSummary(g) {
    const winnerName = g.winner === "g" ? "Gold" : "Silver";
    const loserName = g.winner === "g" ? "Silver" : "Gold";
    const reasonMap = {
      goal: "Rabbit reached goal rank",
      elimination: "all enemy Rabbits captured",
      immobilization: "opponent immobilized",
      repetition: "threefold repetition",
      resignation:
        state.mode === "ai"
          ? (g.winner === state.humanColor ? "AI resigned" : "you resigned")
          : `${loserName} resigned`,
    };
    const reasonText = reasonMap[g.winReason] || g.winReason || "game finished";
    if (state.mode === "ai") {
      return g.winner === state.humanColor
        ? `You win (${winnerName}) — ${reasonText}`
        : `AI wins (${winnerName}) — ${reasonText}`;
    }
    return `${winnerName} wins — ${reasonText}`;
  }

  function recordOutcomeIfNeeded() {
    const g = state.game;
    if (!Storage || state.recorded || g.status !== "win") return;
    state.recorded = true;

    let outcomeForUser = "draw";
    if (g.winner) {
      if (state.mode === "ai") {
        outcomeForUser = g.winner === state.humanColor ? "win" : "loss";
      } else {
        outcomeForUser = g.winner === "g" ? "p1_win" : "p2_win";
      }
    }

    const moves = g.turnHistory.map((item) => `${item.turnNumber}${item.mover}: ${item.notation}`);
    if (g.turnSteps && g.turnSteps.length > 0) {
      const partial = g.turnSteps.flatMap((s) => s.notations).join(" ");
      if (partial) {
        moves.push(`${g.turnNumber}${g.turn} (partial): ${partial}`);
      }
    }

    const initBoardRaw =
      (g.turnHistory[0] && g.turnHistory[0].startSnap && g.turnHistory[0].startSnap.board) ||
      (g.turnSteps[0] && g.turnSteps[0].snapshot && g.turnSteps[0].snapshot.board) ||
      g.board;

    const entry = Storage.recordCompletedGame(GAME_ID, {
      mode: state.mode,
      difficulty: state.mode === "ai" ? state.difficulty : null,
      humanSide: state.mode === "ai" ? state.humanColor : null,
      winnerSide: g.winner || null,
      firstPlayerSide: "g",
      outcomeForUser,
      endReason: g.winReason || "win",
      resultLabel: buildResultSummary(g),
      moveCount: g.turnHistory.length,
      moves,
      initialBoard: initBoardRaw.map((p) => (p ? (p.color === "g" ? p.type : p.type.toLowerCase()) : null)),
      finalBoard: g.board.map((p) => (p ? (p.color === "g" ? p.type : p.type.toLowerCase()) : null)),
      startedAt: state.startedAt,
      endedAt: Date.now(),
    });
    if (entry && entry.ratingChange) {
      state.lastRatingChange = entry.ratingChange;
    }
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
    gain.gain.setValueAtTime(0.075, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(state.audioCtx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  function playStepSound(record) {
    const hadCapture = record && record.notations.some((n) => n.endsWith("x"));
    if (hadCapture) {
      playTone(250, 0.12, "triangle", 0);
      playTone(190, 0.14, "triangle", 0.08);
    } else {
      playTone(430, 0.06, "sine", 0);
    }
  }

  function playWinSound() {
    playTone(523.25, 0.12, "sine", 0);
    playTone(659.25, 0.12, "sine", 0.1);
    playTone(783.99, 0.24, "sine", 0.2);
  }

  function clearAiTimers() {
    for (const id of state.aiTimerIds) {
      clearTimeout(id);
    }
    state.aiTimerIds = [];
  }

  function getAiColor() {
    return state.humanColor === "g" ? "s" : "g";
  }

  function canHumanInteract() {
    if (state.replay || state.isAiThinking || state.game.status !== "playing") return false;
    if (state.game.phase === "setup") {
      return state.mode === "pvp" || state.game.setupTurn === state.humanColor;
    }
    return state.mode === "pvp" || state.game.turn === state.humanColor;
  }

  function clearSelection() {
    state.selectedSq = null;
    state.pushSourceSq = null;
    state.pushEnemySq = null;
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
    const humanColor = r ? r.entry.humanSide : state.humanColor;
    const topColor = state.flipped ? "g" : "s";
    const bottomColor = state.flipped ? "s" : "g";

    if (mode !== "ai") {
      if (topRatingEl) topRatingEl.classList.add("hidden");
      if (bottomRatingEl) bottomRatingEl.classList.add("hidden");
      return;
    }

    if (r) {
      const rc = r.entry.ratingChange;
      if (rc) {
        const setReplayEl = (el, side) => {
          if (!el) return;
          const isHuman = side === humanColor;
          const val = isHuman ? rc.playerAfter : rc.engineAfter;
          const d = isHuman ? rc.playerDelta : rc.engineDelta;
          el.innerHTML = `${val}${deltaBadgeHtml(d)}`;
          el.classList.remove("hidden");
        };
        setReplayEl(topRatingEl, topColor);
        setReplayEl(bottomRatingEl, bottomColor);
      } else {
        if (topRatingEl) topRatingEl.classList.add("hidden");
        if (bottomRatingEl) bottomRatingEl.classList.add("hidden");
      }
      return;
    }

    const pRating = Storage.getPlayerRating(GAME_ID);
    const eRating = Storage.getEngineRating(GAME_ID, state.difficulty);
    const rc = state.game.status !== "playing" ? state.lastRatingChange : null;

    const setLiveEl = (el, side) => {
      if (!el) return;
      const isHuman = side === humanColor;
      const rObj = isHuman ? pRating : eRating;
      const d = rc ? (isHuman ? rc.playerDelta : rc.engineDelta) : null;
      el.innerHTML = `${formatRatingVal(rObj)}${deltaBadgeHtml(d)}`;
      el.title = rObj ? `Glicko-2 rating (RD ±${Math.round(rObj.rd)})` : "";
      el.classList.remove("hidden");
    };
    setLiveEl(topRatingEl, topColor);
    setLiveEl(bottomRatingEl, bottomColor);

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

  function renderPlayers() {
    const r = state.replay;
    const mode = r ? r.entry.mode : state.mode;
    const humanColor = r ? r.entry.humanSide : state.humanColor;
    const captured = r && r.frame && r.frame.captured ? r.frame.captured : state.game.captured;

    const topColor = state.flipped ? "g" : "s";
    const bottomColor = state.flipped ? "s" : "g";

    const labelFor = (color) => {
      const name = color === "g" ? "Gold" : "Silver";
      if (mode === "ai") {
        return color === humanColor ? `You (${name})` : `AI (${name})`;
      }
      return `Player (${name})`;
    };

    topNameEl.textContent = labelFor(topColor);
    bottomNameEl.textContent = labelFor(bottomColor);
    topSwatchEl.className = `player-swatch ${topColor === "g" ? "swatch-gold" : "swatch-silver"}`;
    bottomSwatchEl.className = `player-swatch ${bottomColor === "g" ? "swatch-gold" : "swatch-silver"}`;

    const renderCap = (el, sideColor) => {
      const list = captured[sideColor] || [];
      el.innerHTML = list
        .map((p) => {
          const cls = p.color === "g" ? "gold" : "silver";
          const name = (Engine.PIECE_NAMES && Engine.PIECE_NAMES[p.type]) || p.type;
          return `<span class="captured-chip ${cls}" title="${name}">${p.type}</span>`;
        })
        .join("");
    };

    renderCap(topCapturedEl, topColor);
    renderCap(bottomCapturedEl, bottomColor);
    renderRatings();
  }

  function renderStatusAndSteps() {
    if (state.replay) {
      statusEl.classList.remove("status-win");
      statusEl.textContent = state.replay.entry.resultLabel || "Saved Game Replay";
      setupPanelEl.classList.add("hidden");
      turnActionsEl.classList.add("hidden");
      stepsBarEl.classList.add("hidden");
      return;
    }

    const g = state.game;
    statusEl.classList.remove("status-win");

    if (g.status === "win") {
      statusEl.classList.add("status-win");
      const winnerName = g.winner === "g" ? "Gold" : "Silver";
      const loserName = g.winner === "g" ? "Silver" : "Gold";
      const reasonMap = {
        goal: "Rabbit reached goal rank",
        elimination: "all enemy Rabbits captured",
        immobilization: "opponent immobilized",
        repetition: "threefold repetition",
        resignation:
          state.mode === "ai"
            ? (g.winner === state.humanColor ? "AI resigned" : "you resigned")
            : `${loserName} resigned`,
      };
      const reasonText = reasonMap[g.winReason] || g.winReason;
      if (state.mode === "ai") {
        statusEl.textContent =
          g.winner === state.humanColor
            ? `You win (${winnerName}) — ${reasonText}!`
            : `AI wins (${winnerName}) — ${reasonText}!`;
      } else {
        statusEl.textContent = `${winnerName} wins — ${reasonText}!`;
      }
      setupPanelEl.classList.add("hidden");
      turnActionsEl.classList.add("hidden");
      stepsBarEl.classList.add("hidden");
      return;
    }

    if (g.phase === "setup") {
      const sideName = g.setupTurn === "g" ? "Gold" : "Silver";
      statusEl.textContent =
        state.isEngineLoading && state.mode === "ai" && g.setupTurn === getAiColor()
          ? "Loading bot_sharp engine..."
          : `Setup: Arrange ${sideName} pieces`;
      setupPanelEl.classList.remove("hidden");
      turnActionsEl.classList.add("hidden");
      stepsBarEl.classList.add("hidden");
      return;
    }

    setupPanelEl.classList.add("hidden");
    turnActionsEl.classList.remove("hidden");
    stepsBarEl.classList.remove("hidden");

    const turnName = g.turn === "g" ? "Gold" : "Silver";
    if (state.mode === "ai" && g.turn === getAiColor()) {
      statusEl.textContent = state.isEngineLoading
        ? "Loading bot_sharp engine..."
        : `AI (${turnName}) is moving...`;
    } else if (state.pushEnemySq !== null) {
      statusEl.textContent = `${turnName}: Choose push destination`;
    } else if (g.lastStepPull) {
      statusEl.textContent = `${turnName}: Move, or click purple enemy to Pull`;
    } else {
      statusEl.textContent = `${turnName}'s turn`;
    }

    stepsCountEl.textContent = `${g.stepsLeft} / 4`;
    const pips = Array.from(stepPipsEl.children);
    pips.forEach((pip, idx) => {
      pip.classList.toggle("active", idx < g.stepsLeft);
    });
  }

  function renderTurnLog() {
    if (state.replay) {
      const moves = Array.isArray(state.replay.entry.moves) ? state.replay.entry.moves : [];
      const activeIdx = state.replay.index;
      turnCountEl.textContent = `${moves.length} ${moves.length === 1 ? "turn" : "turns"}`;

      if (moves.length === 0) {
        moveListEl.innerHTML = `<li class="move-empty">No completed turns</li>`;
        return;
      }

      moveListEl.innerHTML = moves
        .map((line, idx) => {
          return `<li class="move-row"><button type="button" class="replay-move-btn replay-move-line-btn${activeIdx === idx + 1 ? " active" : ""}" data-replay-ply="${idx + 1}">${escapeHtml(line)}</button></li>`;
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

    const hist = state.game.turnHistory;
    turnCountEl.textContent = `${hist.length} ${hist.length === 1 ? "turn" : "turns"}`;

    if (hist.length === 0) {
      moveListEl.innerHTML = `<li class="move-empty">No completed turns yet</li>`;
      return;
    }

    moveListEl.innerHTML = hist
      .map((item) => {
        const prefix = `${item.turnNumber}${item.mover}`;
        return `<li class="move-row"><span class="move-num">${escapeHtml(prefix)}</span><span>${escapeHtml(item.notation)}</span></li>`;
      })
      .join("");
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function renderBoardCoords() {
    if (boardRanksEl) {
      const ranks = [];
      for (let visualRow = 0; visualRow < 8; visualRow += 1) {
        const row = state.flipped ? 7 - visualRow : visualRow;
        ranks.push(`<span class="coord-axis-label">${8 - row}</span>`);
      }
      boardRanksEl.innerHTML = ranks.join("");
    }
    if (boardFilesEl) {
      const files = [];
      for (let visualCol = 0; visualCol < 8; visualCol += 1) {
        const col = state.flipped ? 7 - visualCol : visualCol;
        files.push(`<span class="coord-axis-label">${Engine.FILES[col]}</span>`);
      }
      boardFilesEl.innerHTML = files.join("");
    }
  }

  function computeArimaaHighlights() {
    const g = state.game;
    const stepTargets = new Set();
    const pushableEnemies = new Set();
    const pushTargets = new Set();
    const pullableEnemies = new Set();

    if (canHumanInteract() && g.phase === "playing") {
      if (state.pushSourceSq !== null && state.pushEnemySq !== null) {
        const actions = Engine.getLegalActions(g, state.pushSourceSq);
        for (const a of actions) {
          if (a.kind === "push" && a.enemySq === state.pushEnemySq) {
            pushTargets.add(a.enemyTo);
          }
        }
      } else if (state.selectedSq !== null) {
        const actions = Engine.getLegalActions(g, state.selectedSq);
        for (const a of actions) {
          if (a.kind === "step") stepTargets.add(a.to);
          if (a.kind === "push") pushableEnemies.add(a.enemySq);
        }
      }

      if (g.lastStepPull && g.stepsLeft >= 1) {
        for (const a of Engine.getLegalActions(g)) {
          if (a.kind === "finish_pull") {
            pullableEnemies.add(a.from);
          }
        }
      }
    }

    return { stepTargets, pushableEnemies, pushTargets, pullableEnemies };
  }

  function updateTargetHighlights() {
    const { stepTargets, pushableEnemies, pushTargets, pullableEnemies } = computeArimaaHighlights();
    boardEl.querySelectorAll(".square").forEach((btn) => {
      const sq = Number(btn.dataset.square);
      btn.classList.remove(
        "selected",
        "push-source",
        "legal-step",
        "legal-push-target",
        "pushable-enemy",
        "pullable-enemy"
      );
      if (sq === state.setupSelectedSq || sq === state.selectedSq) {
        btn.classList.add("selected");
      }
      if (sq === state.pushSourceSq || sq === state.pushEnemySq) {
        btn.classList.add("push-source");
      }
      if (stepTargets.has(sq)) {
        btn.classList.add("legal-step");
      }
      if (pushTargets.has(sq)) {
        btn.classList.add("legal-push-target");
      }
      if (pushableEnemies.has(sq)) {
        btn.classList.add("pushable-enemy");
      }
      if (pullableEnemies.has(sq)) {
        btn.classList.add("pullable-enemy");
      }
    });
  }

  function renderBoard() {
    const r = state.replay;
    const g = state.game;
    const board = r && r.frame && r.frame.fullBoard ? r.frame.fullBoard : g.board;
    const isPlayingPhase = r ? true : g.phase === "playing";
    const hiSet = new Set(r && r.frame ? r.frame.highlightSquares : []);
    const humanReady = canHumanInteract();

    renderBoardCoords();

    const { stepTargets, pushableEnemies, pushTargets, pullableEnemies } = r
      ? { stepTargets: new Set(), pushableEnemies: new Set(), pushTargets: new Set(), pullableEnemies: new Set() }
      : computeArimaaHighlights();

    const focusedSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;
    boardEl.innerHTML = "";

    for (let visualRow = 0; visualRow < 8; visualRow += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = "board-row";
      rowEl.setAttribute("role", "row");

      for (let visualCol = 0; visualCol < 8; visualCol += 1) {
        const row = state.flipped ? 7 - visualRow : visualRow;
        const col = state.flipped ? 7 - visualCol : visualCol;
        const sq = Engine.coordsToSquare(row, col);
        const piece = board[sq];
        const isDark = (row + col) % 2 === 1;
        const trap = Engine.isTrap(sq);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `square ${isDark ? "dark" : "light"}${trap ? " trap" : ""}`;
        btn.setAttribute("role", "gridcell");
        btn.dataset.square = String(sq);

        const sqLabel = Engine.squareName(sq);
        const frozenForLabel = piece ? isPlayingPhase && Engine.isFrozen(board, sq) : false;
        const pieceDesc = piece
          ? `${piece.color === "g" ? "Gold" : "Silver"} ${(Engine.PIECE_NAMES && Engine.PIECE_NAMES[piece.type]) || piece.type} (strength ${Engine.STRENGTH[piece.type]})${frozenForLabel ? ", frozen" : ""}`
          : "empty";
        btn.setAttribute("aria-label", `${sqLabel}${trap ? " trap" : ""}, ${pieceDesc}`);

        if (sq === state.setupSelectedSq || sq === state.selectedSq) {
          btn.classList.add("selected");
        }
        if (r && hiSet.has(sq)) {
          btn.classList.add("last-move");
        }
        if (sq === state.pushSourceSq || sq === state.pushEnemySq) {
          btn.classList.add("push-source");
        }
        if (stepTargets.has(sq)) {
          btn.classList.add("legal-step");
        }
        if (pushTargets.has(sq)) {
          btn.classList.add("legal-push-target");
        }
        if (pushableEnemies.has(sq)) {
          btn.classList.add("pushable-enemy");
        }
        if (pullableEnemies.has(sq)) {
          btn.classList.add("pullable-enemy");
        }

        if (piece) {
          const frozen = isPlayingPhase && Engine.isFrozen(board, sq);
          const token = document.createElement("div");
          const movable =
            humanReady &&
            ((g.phase === "setup" && piece.color === g.setupTurn) ||
              (g.phase === "playing" && piece.color === g.turn && !frozen));

          token.className = `piece-token ${piece.color === "g" ? "gold" : "silver"}${
            frozen ? " frozen" : ""
          }${movable ? " movable" : ""}`;
          token.innerHTML = pieceIconSvg(piece.type);

          const strBadge = document.createElement("span");
          strBadge.className = "strength-badge";
          strBadge.setAttribute("aria-hidden", "true");
          strBadge.textContent = String(Engine.STRENGTH[piece.type]);
          token.appendChild(strBadge);

          if (frozen) {
            const fBadge = document.createElement("span");
            fBadge.className = "frozen-badge";
            fBadge.setAttribute("aria-hidden", "true");
            fBadge.textContent = "❄";
            fBadge.title = "Frozen";
            token.appendChild(fBadge);
          }

          btn.appendChild(token);

          if (pushableEnemies.has(sq)) {
            const tag = document.createElement("span");
            tag.className = "action-tag push";
            tag.setAttribute("aria-hidden", "true");
            tag.textContent = "PUSH";
            btn.appendChild(tag);
          } else if (pullableEnemies.has(sq)) {
            const tag = document.createElement("span");
            tag.className = "action-tag pull";
            tag.setAttribute("aria-hidden", "true");
            tag.textContent = "PULL";
            btn.appendChild(tag);
          }
        }

        btn.addEventListener("click", () => onSquareClick(sq));
        rowEl.appendChild(btn);
      }

      boardEl.appendChild(rowEl);
    }

    if (BoardNav && focusedSq !== null) {
      BoardNav.restoreBoardFocus(boardEl, focusedSq);
    }
  }

  function isDifficultyLocked() {
    const g = state.game;
    return g.status === "playing" && (g.phase === "playing" || g.setupTurn === "s");
  }

  function syncDifficultyLock() {
    const locked = isDifficultyLocked();
    if (difficultyGroup) {
      difficultyGroup.classList.toggle("is-locked", locked);
      const levelsEl = difficultyGroup.querySelector(".segmented-levels");
      if (levelsEl) {
        levelsEl.setAttribute("aria-disabled", String(locked));
        if (locked) {
          levelsEl.title = "AI level is locked during a game. Start a new game to change.";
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

  function renderControls() {
    if (state.replay) {
      if (controlsSectionEl) controlsSectionEl.classList.add("hidden");
      endTurnBtn.disabled = true;
      undoStepBtn.disabled = true;
      resignBtn.disabled = true;
      return;
    }

    if (controlsSectionEl) controlsSectionEl.classList.remove("hidden");
    if (state.mode === "ai") {
      difficultyGroup.classList.remove("hidden");
      colorGroup.classList.remove("hidden");
      if (engineLevelBadge) {
        engineLevelBadge.classList.toggle("loading", state.isEngineLoading);
        if (state.isEngineLoading) {
          engineLevelBadge.textContent = "bot_sharp • Loading…";
        } else {
          engineLevelBadge.textContent =
            state.difficulty === "8" ? "bot_sharp • Max" : `bot_sharp • Lvl ${state.difficulty}`;
        }
      }
      syncDifficultyLock();
    } else {
      difficultyGroup.classList.add("hidden");
      colorGroup.classList.add("hidden");
    }

    const g = state.game;
    const minUndoTurns = state.mode === "ai" && state.humanColor === "s" ? 2 : 1;
    endTurnBtn.disabled = state.isAiThinking || !Engine.canEndTurn(g);
    undoStepBtn.disabled =
      state.isAiThinking ||
      g.phase !== "playing" ||
      g.status !== "playing" ||
      (g.turnSteps.length === 0 && g.turnHistory.length < minUndoTurns);
    resignBtn.disabled =
      g.status !== "playing" ||
      g.phase !== "playing" ||
      (g.turnHistory.length === 0 && g.turnSteps.length === 0);
  }

  function renderAll() {
    renderBoard();
    renderPlayers();
    renderStatusAndSteps();
    renderTurnLog();
    renderControls();
  }

  function completeEndTurn() {
    if (!Engine.canEndTurn(state.game)) return;
    if (resignConfirm) resignConfirm.reset();
    clearSelection();
    Engine.endTurn(state.game, true);
    if (state.game.status === "win") {
      playWinSound();
      recordOutcomeIfNeeded();
    }
    persistActiveGame();
    renderAll();
    scheduleAiTurnIfNeeded();
  }

  function executeHumanAction(action) {
    if (resignConfirm) resignConfirm.reset();
    clearSelection();
    const record = Engine.applyAction(state.game, action);
    if (!record) return;
    playStepSound(record);

    if (state.game.stepsLeft === 0 && Engine.canEndTurn(state.game)) {
      completeEndTurn();
      return;
    }
    persistActiveGame();
    renderAll();
  }

  function onSquareClick(sq) {
    if (!canHumanInteract()) return;
    const g = state.game;

    if (g.phase === "setup") {
      const piece = g.board[sq];
      if (!piece || piece.color !== g.setupTurn) {
        state.setupSelectedSq = null;
        renderBoard();
        return;
      }
      if (state.setupSelectedSq === null) {
        state.setupSelectedSq = sq;
      } else if (state.setupSelectedSq === sq) {
        state.setupSelectedSq = null;
      } else {
        Engine.swapSetupPieces(g, state.setupSelectedSq, sq);
        state.setupSelectedSq = null;
        playTone(460, 0.05, "sine");
      }
      renderBoard();
      return;
    }

    // Playing phase
    // 1. Completing a pull from previous step (unless player selected a friendly piece to push this enemy)
    if (g.lastStepPull && g.stepsLeft >= 1) {
      const selectedCanPushSq =
        state.selectedSq !== null &&
        Engine.getLegalActions(g, state.selectedSq).some((a) => a.kind === "push" && a.enemySq === sq);
      if (!selectedCanPushSq) {
        const pullAct = Engine.getLegalActions(g, sq).find((a) => a.kind === "finish_pull");
        if (pullAct) {
          executeHumanAction(pullAct);
          return;
        }
      }
    }

    // 2. Completing a push target selection
    if (state.pushSourceSq !== null && state.pushEnemySq !== null) {
      const pushAct = Engine.getLegalActions(g, state.pushSourceSq).find(
        (a) => a.kind === "push" && a.enemySq === state.pushEnemySq && a.enemyTo === sq
      );
      if (pushAct) {
        executeHumanAction(pushAct);
        return;
      }
      if (sq === state.pushEnemySq || sq === state.pushSourceSq) {
        state.pushSourceSq = null;
        state.pushEnemySq = null;
        renderAll();
        return;
      }
    }

    // 3. With a friendly piece selected: check 1-step or starting a push
    if (state.selectedSq !== null) {
      if (state.selectedSq === sq) {
        clearSelection();
        renderAll();
        return;
      }

      const actions = Engine.getLegalActions(g, state.selectedSq);
      const stepAct = actions.find((a) => a.kind === "step" && a.to === sq);
      if (stepAct) {
        executeHumanAction(stepAct);
        return;
      }

      const hasPushOnEnemy = actions.some((a) => a.kind === "push" && a.enemySq === sq);
      if (hasPushOnEnemy) {
        state.pushSourceSq = state.selectedSq;
        state.pushEnemySq = sq;
        state.selectedSq = null;
        renderAll();
        return;
      }
    }

    // 4. Selecting a new friendly unfrozen piece
    const clicked = g.board[sq];
    if (clicked && clicked.color === g.turn && !Engine.isFrozen(g.board, sq)) {
      clearSelection();
      state.selectedSq = sq;
      renderAll();
    } else if (state.selectedSq !== null || state.pushSourceSq !== null) {
      clearSelection();
      renderAll();
    }
  }

  const SHARP_LEVELS = {
    "1": { maxDepth: 4, maxTime: 0.04, randDelta: 120, setupMode: 3 },
    "2": { maxDepth: 4, maxTime: 0.08, randDelta: 60, setupMode: 2 },
    "3": { maxDepth: 8, maxTime: 0.14, randDelta: 35, setupMode: 2 },
    "4": { maxDepth: 8, maxTime: 0.25, randDelta: 20, setupMode: 1 },
    "5": { maxDepth: 12, maxTime: 0.40, randDelta: 12, setupMode: 1 },
    "6": { maxDepth: 12, maxTime: 0.65, randDelta: 6, setupMode: 1 },
    "7": { maxDepth: 16, maxTime: 1.00, randDelta: 2, setupMode: 1 },
    "8": { maxDepth: 96, maxTime: 1.60, randDelta: 0, setupMode: 1 },
  };

  let aiWorker = null;
  let aiWorkerFailed = false;
  let aiWorkerReady = false;
  let aiReqId = 0;
  const aiPending = new Map();
  let aiSearchSeq = 0;

  function ensureAiWorker() {
    if (aiWorkerFailed || typeof Worker === "undefined") {
      return null;
    }
    if (aiWorker) return aiWorker;
    try {
      aiWorker = new Worker("ai-worker.js");
      aiWorker.onmessage = (e) => {
        const m = e.data;
        if (!m) return;
        if (m.type === "status") {
          state.isEngineLoading = m.state === "loading";
          if (m.state === "ready") aiWorkerReady = true;
          renderStatusAndSteps();
          renderControls();
          return;
        }
        if (!m.id) return;
        const p = aiPending.get(m.id);
        if (!p) return;
        aiPending.delete(m.id);
        if (m.type === "error") p.reject(new Error(m.message || "Worker error"));
        else p.resolve(m);
      };
      aiWorker.onerror = (err) => {
        aiWorkerFailed = true;
        if (aiWorker) {
          aiWorker.terminate();
          aiWorker = null;
        }
        state.isEngineLoading = false;
        renderStatusAndSteps();
        renderControls();
        for (const p of aiPending.values()) p.reject(err);
        aiPending.clear();
      };
      return aiWorker;
    } catch {
      aiWorkerFailed = true;
      return null;
    }
  }

  function callWorker(payload) {
    const worker = ensureAiWorker();
    if (!worker) return Promise.reject(new Error("Worker unavailable"));
    return new Promise((resolve, reject) => {
      const id = ++aiReqId;
      aiPending.set(id, { resolve, reject, type: payload.type });
      worker.postMessage({ id, ...payload });
    });
  }

  function terminateAiWorker() {
    if (aiWorker) {
      try {
        aiWorker.terminate();
      } catch {
        // ignore
      }
      aiWorker = null;
    }
    aiWorkerReady = false;
    state.isEngineLoading = false;
    for (const p of aiPending.values()) {
      p.reject(new Error("Cancelled"));
    }
    aiPending.clear();
  }

  function cancelPendingAi() {
    aiSearchSeq += 1;
    clearAiTimers();
    const hasActiveSearch = Array.from(aiPending.values()).some((p) => p.type !== "warmup");
    if (hasActiveSearch) {
      terminateAiWorker();
    }
  }

  function prewarmSharp() {
    if (
      state.replay ||
      state.mode !== "ai" ||
      aiWorkerReady ||
      aiWorkerFailed ||
      typeof Worker === "undefined" ||
      window.location.protocol === "file:" ||
      (navigator.connection && navigator.connection.saveData)
    ) {
      return;
    }
    callWorker({ type: "warmup" }).catch(() => {});
  }

  function scheduleIdlePrewarm() {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => prewarmSharp(), { timeout: 1500 });
    } else {
      setTimeout(prewarmSharp, 700);
    }
  }

  function boardToSharpString(board) {
    const rows = [];
    for (let r = 0; r < 8; r += 1) {
      let rowStr = "";
      for (let c = 0; c < 8; c += 1) {
        const p = board[r * 8 + c];
        if (!p) rowStr += ".";
        else rowStr += p.color === "g" ? p.type : p.type.toLowerCase();
      }
      rows.push(rowStr);
    }
    return rows.join("/");
  }

  function stepDestSquare(fromSq, dirChar) {
    const { row, col } = Engine.squareToCoords(fromSq);
    if (dirChar === "n" && row > 0) return Engine.coordsToSquare(row - 1, col);
    if (dirChar === "s" && row < 7) return Engine.coordsToSquare(row + 1, col);
    if (dirChar === "e" && col < 7) return Engine.coordsToSquare(row, col + 1);
    if (dirChar === "w" && col > 0) return Engine.coordsToSquare(row, col - 1);
    return null;
  }

  function parseSharpMoveToActions(game, moveStr) {
    if (!moveStr || typeof moveStr !== "string") return null;
    const rawTokens = moveStr.trim().split(/\s+/).filter(Boolean);
    const stepTokens = [];
    for (const tok of rawTokens) {
      if (tok === "pass" || tok === "qpss" || tok.endsWith("x")) continue;
      if (tok.length >= 4) {
        const fromSq = Engine.parseSquare(tok.slice(1, 3));
        const toSq = fromSq !== null ? stepDestSquare(fromSq, tok[3]) : null;
        if (fromSq === null || toSq === null) return null;
        const color = tok[0] === tok[0].toUpperCase() ? "g" : "s";
        stepTokens.push({ color, fromSq, toSq });
      }
    }
    if (stepTokens.length === 0) return null;

    // Clone game state minimally to validate each action sequentially via Engine
    const sim = {
      board: game.board.map((p) => (p ? { color: p.color, type: p.type } : null)),
      phase: "playing",
      turn: game.turn,
      turnNumber: game.turnNumber,
      stepsLeft: 4,
      turnStartBoardKey: game.turnStartBoardKey,
      turnSteps: [],
      lastStepPull: null,
      captured: { g: [], s: [] },
      status: "playing",
      winner: null,
      winReason: null,
    };

    const actions = [];
    const aiColor = game.turn;

    for (let i = 0; i < stepTokens.length; i += 1) {
      const cur = stepTokens[i];
      let act = null;

      if (cur.color !== aiColor) {
        // Enemy moved first => push: next token must be friendly piece moving into cur.fromSq
        const next = stepTokens[i + 1];
        if (!next || next.color !== aiColor || next.toSq !== cur.fromSq) return null;
        act = {
          kind: "push",
          from: next.fromSq,
          enemySq: cur.fromSq,
          enemyTo: cur.toSq,
        };
        i += 1;
      } else {
        const next = stepTokens[i + 1];
        if (next && next.color !== aiColor && next.toSq === cur.fromSq) {
          act = {
            kind: "pull",
            from: cur.fromSq,
            to: cur.toSq,
            enemySq: next.fromSq,
          };
          i += 1;
        } else {
          act = {
            kind: "step",
            from: cur.fromSq,
            to: cur.toSq,
          };
        }
      }

      const legal = Engine.getLegalActions(sim);
      const matched = legal.find((a) => {
        if (a.kind !== act.kind) return false;
        if (a.from !== act.from) return false;
        if (act.kind === "step") return a.to === act.to;
        if (act.kind === "push") return a.enemySq === act.enemySq && a.enemyTo === act.enemyTo;
        if (act.kind === "pull") return a.to === act.to && a.enemySq === act.enemySq;
        return false;
      });
      if (!matched) return null;
      Engine.applyAction(sim, matched);
      actions.push(matched);
    }

    if (!Engine.canEndTurn(sim)) return null;
    return actions;
  }

  function applySharpPlacements(board, color, placementsStr) {
    if (!placementsStr || typeof placementsStr !== "string") return false;
    const tokens = placementsStr.trim().split(/\s+/).filter(Boolean);
    if (tokens.length !== 16) return false;

    const rows = color === "g" ? [6, 7] : [0, 1];
    const parsed = [];
    const seen = new Set();
    for (const tok of tokens) {
      if (tok.length !== 3) return false;
      const sq = Engine.parseSquare(tok.slice(1, 3));
      if (sq === null || seen.has(sq)) return false;
      seen.add(sq);
      const r = Math.floor(sq / 8);
      if (!rows.includes(r)) return false;
      const pColor = tok[0] === tok[0].toUpperCase() ? "g" : "s";
      if (pColor !== color) return false;
      parsed.push({ sq, piece: { color, type: tok[0].toUpperCase() } });
    }

    for (const r of rows) {
      for (let c = 0; c < 8; c += 1) {
        board[r * 8 + c] = null;
      }
    }
    for (const item of parsed) {
      board[item.sq] = item.piece;
    }
    return true;
  }

  async function scheduleAiSetupIfNeeded() {
    const g = state.game;
    if (state.replay || state.mode !== "ai" || g.phase !== "setup" || g.setupTurn !== getAiColor()) {
      return;
    }
    const aiColor = getAiColor();
    const cfg = SHARP_LEVELS[state.difficulty] || SHARP_LEVELS["4"];

    let placed = false;
    if (Number(state.difficulty) > 1) {
      aiSearchSeq += 1;
      const mySeq = aiSearchSeq;
      state.isAiThinking = true;
      renderStatusAndSteps();
      renderControls();
      try {
        const res = await callWorker({
          type: "setup",
          boardStr: boardToSharpString(g.board),
          pla: aiColor === "g" ? 1 : 0,
          mode: cfg.setupMode,
          seed: (Date.now() ^ (Math.random() * 1e9)) | 0,
        });
        if (state.replay || mySeq !== aiSearchSeq || g !== state.game || g.phase !== "setup" || g.setupTurn !== aiColor) return;
        placed = applySharpPlacements(g.board, aiColor, res && res.placements);
      } catch {
        if (state.replay || mySeq !== aiSearchSeq || g !== state.game || g.phase !== "setup" || g.setupTurn !== aiColor) return;
        placed = false;
      }
      state.isAiThinking = false;
    }

    if (state.replay || g !== state.game || g.phase !== "setup" || g.setupTurn !== aiColor) {
      return;
    }

    if (!placed) {
      if (Number(state.difficulty) <= 2) {
        Engine.randomizeSetup(g.board, aiColor);
      } else {
        Engine.applyStandardSetup(g.board, aiColor);
      }
    }

    Engine.confirmSetup(g);
    persistActiveGame();
    renderAll();
    scheduleAiTurnIfNeeded();
  }

  function scheduleAiTurnIfNeeded() {
    const g = state.game;
    if (
      state.replay ||
      state.mode !== "ai" ||
      g.phase !== "playing" ||
      g.status !== "playing" ||
      g.turn !== getAiColor()
    ) {
      state.isAiThinking = false;
      renderControls();
      return;
    }

    cancelPendingAi();
    state.isAiThinking = true;
    renderStatusAndSteps();
    renderControls();
    const mySeq = aiSearchSeq;
    const levelKey = state.difficulty;
    const cfg = SHARP_LEVELS[levelKey] || SHARP_LEVELS["4"];

    const thinkId = setTimeout(async () => {
      if (mySeq !== aiSearchSeq) return;
      let actions = null;
      try {
        const res = await callWorker({
          type: "search",
          boardStr: boardToSharpString(g.board),
          pla: g.turn === "g" ? 1 : 0,
          turnNumber: g.turnNumber,
          maxDepth: cfg.maxDepth,
          maxTime: cfg.maxTime,
          randDelta: cfg.randDelta,
          seed: (Date.now() ^ (Math.random() * 1e9)) | 0,
        });
        if (mySeq !== aiSearchSeq) return;
        actions = parseSharpMoveToActions(g, res && res.moveStr);
      } catch {
        // Fallback to built-in JS engine (e.g. file:// protocol)
      }
      if (mySeq !== aiSearchSeq) return;
      if (!actions || actions.length === 0) {
        actions = Engine.chooseAiTurn(g, levelKey);
      }
      if (!actions || actions.length === 0) {
        state.isAiThinking = false;
        renderAll();
        return;
      }

      actions.forEach((act, idx) => {
        const stepId = setTimeout(() => {
          if (mySeq !== aiSearchSeq) return;
          const rec = Engine.applyAction(g, act);
          playStepSound(rec);
          renderAll();

          if (idx === actions.length - 1) {
            const endId = setTimeout(() => {
              if (mySeq !== aiSearchSeq) return;
              state.isAiThinking = false;
              if (Engine.canEndTurn(g)) {
                Engine.endTurn(g, true);
                if (g.status === "win") {
                  playWinSound();
                  recordOutcomeIfNeeded();
                }
              }
              persistActiveGame();
              renderAll();
            }, 180);
            state.aiTimerIds.push(endId);
          }
        }, idx * 240);
        state.aiTimerIds.push(stepId);
      });
    }, 140);

    state.aiTimerIds.push(thinkId);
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

    if (resignConfirm) resignConfirm.reset();
    cancelPendingAi();
    state.isAiThinking = false;
    state.setupSelectedSq = null;
    clearSelection();
    if (state.replay && state.replay.player) {
      state.replay.player.destroy();
    }

    state.flipped = entry.mode === "ai" && entry.humanSide === "s";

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
          playTone(430, 0.06, "sine", 0);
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
    if (resignConfirm) resignConfirm.reset();
    if (HistoryUI && typeof HistoryUI.resetCopyFeedback === "function") {
      HistoryUI.resetCopyFeedback(copyLogBtn, "Log");
    }
    cancelPendingAi();
    state.isAiThinking = false;
    state.setupSelectedSq = null;
    clearSelection();
    state.game = Engine.createGame(false);
    state.flipped = state.mode === "ai" && state.humanColor === "s";
    state.startedAt = Date.now();
    state.recorded = false;
    state.lastRatingChange = null;
    persistActiveGame();
    renderAll();
    if (state.game.phase === "setup") {
      scheduleAiSetupIfNeeded();
    } else {
      scheduleAiTurnIfNeeded();
    }
    scheduleIdlePrewarm();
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
    soundIconEl.innerHTML = state.soundEnabled
      ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
      : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  }

  function restoreSavedOrStartNew() {
    const saved = Storage ? Storage.getActiveGame(GAME_ID) : null;
    const hasSavedProgress =
      saved &&
      !saved.isFinished &&
      saved.game &&
      saved.game.status === "playing" &&
      Array.isArray(saved.game.board) &&
      saved.game.board.length === 64 &&
      ((Array.isArray(saved.game.turnHistory) && saved.game.turnHistory.length > 0) ||
        (Array.isArray(saved.game.turnSteps) && saved.game.turnSteps.length > 0) ||
        (saved.game.phase === "setup" && saved.game.setupTurn === "s"));
    if (hasSavedProgress) {
      state.mode = saved.mode === "pvp" ? "pvp" : "ai";
      state.difficulty = normalizeDifficulty(saved.difficulty);
      state.humanColor = saved.humanColor === "s" ? "s" : "g";
      state.flipped = Boolean(saved.flipped);
      state.startedAt = Number.isFinite(saved.startedAt) ? saved.startedAt : Date.now();
      state.recorded = Boolean(saved.recorded);

      const g = saved.game;
      g.positionCounts = Object.assign(Object.create(null), g.positionCounts || {});
      g.turnSteps = Array.isArray(g.turnSteps) ? g.turnSteps : [];
      g.turnHistory = Array.isArray(g.turnHistory) ? g.turnHistory : [];
      g.captured = g.captured || { g: [], s: [] };
      state.game = g;

      // Roll back any unfinished AI mid-turn animation steps before resuming AI turn.
      if (state.mode === "ai" && g.phase === "playing" && g.status === "playing" && g.turn === getAiColor()) {
        while (g.turnSteps.length > 0) {
          Engine.undoStep(g);
        }
      }

      syncSegmentedButtons("[data-mode]", "mode", state.mode);
      syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
      syncSegmentedButtons("[data-color]", "color", state.humanColor);
      renderAll();

      if (g.phase === "setup") {
        scheduleAiSetupIfNeeded();
      } else {
        scheduleAiTurnIfNeeded();
      }
      scheduleIdlePrewarm();
      return;
    }

    startNewGame();
  }

  function bindSegmented(selector, dataKey, stateKey, onChange, isLocked) {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled || (isLocked && isLocked())) return;
        const value = btn.dataset[dataKey];
        if (state[stateKey] === value) return;
        state[stateKey] = value;
        buttons.forEach((other) => {
          const active = other === btn;
          other.classList.toggle("active", active);
          other.setAttribute("aria-pressed", String(active));
        });
        savePreferences();
        onChange();
      });
    });
  }

  bindSegmented("[data-mode]", "mode", "mode", startNewGame);
  bindSegmented("[data-difficulty]", "difficulty", "difficulty", () => {
    renderControls();
    renderRatings();
  }, isDifficultyLocked);
  bindSegmented("[data-color]", "color", "humanColor", startNewGame);

  stdSetupBtn.addEventListener("click", () => {
    if (!canHumanInteract() || state.game.phase !== "setup") return;
    state.setupSelectedSq = null;
    Engine.applyStandardSetup(state.game.board, state.game.setupTurn);
    renderAll();
  });

  randSetupBtn.addEventListener("click", () => {
    if (!canHumanInteract() || state.game.phase !== "setup") return;
    state.setupSelectedSq = null;
    Engine.randomizeSetup(state.game.board, state.game.setupTurn);
    renderAll();
  });

  confirmSetupBtn.addEventListener("click", () => {
    if (!canHumanInteract() || state.game.phase !== "setup") return;
    state.setupSelectedSq = null;
    Engine.confirmSetup(state.game);
    playTone(540, 0.08, "sine");
    persistActiveGame();
    renderAll();
    if (state.game.phase === "setup") {
      scheduleAiSetupIfNeeded();
    } else {
      scheduleAiTurnIfNeeded();
    }
  });

  undoStepBtn.addEventListener("click", () => {
    if (state.isAiThinking || state.game.phase !== "playing" || state.game.status !== "playing") {
      return;
    }
    const g = state.game;
    const minUndoTurns = state.mode === "ai" && state.humanColor === "s" ? 2 : 1;
    if (g.turnSteps.length === 0 && g.turnHistory.length < minUndoTurns) {
      return;
    }
    if (resignConfirm) resignConfirm.reset();
    clearSelection();
    if (g.turnSteps.length > 0) {
      Engine.undoStep(g);
    } else if (g.turnHistory.length >= minUndoTurns) {
      if (state.mode === "ai") {
        Engine.undoFullTurn(g);
        if (g.turn !== state.humanColor && g.turnHistory.length > 0) {
          Engine.undoFullTurn(g);
        }
      } else {
        Engine.undoFullTurn(g);
      }
    }
    persistActiveGame();
    renderAll();
    scheduleAiTurnIfNeeded();
  });

  endTurnBtn.addEventListener("click", () => {
    if (!canHumanInteract()) return;
    completeEndTurn();
  });

  flipBtn.addEventListener("click", () => {
    state.flipped = !state.flipped;
    persistActiveGame();
    renderAll();
  });

  function performResign() {
    const g = state.game;
    if (g.status !== "playing" || g.phase !== "playing" || (g.turnHistory.length === 0 && g.turnSteps.length === 0)) {
      return;
    }
    cancelPendingAi();
    state.isAiThinking = false;
    state.setupSelectedSq = null;
    clearSelection();

    const loser = state.mode === "ai" ? state.humanColor : g.turn;
    if (Engine.resignGame(g, loser)) {
      playTone(349.23, 0.14, "sine", 0);
      playTone(293.66, 0.2, "sine", 0.12);
      recordOutcomeIfNeeded();
      persistActiveGame();
      renderAll();
    }
  }

  const resignConfirm = HistoryUI && typeof HistoryUI.createConfirmAction === "function"
    ? HistoryUI.createConfirmAction(resignBtn, {
        defaultLabel: "Resign",
        confirmLabel: "Confirm Resign?",
        onConfirm: performResign,
      })
    : null;
  if (!resignConfirm) {
    resignBtn.addEventListener("click", performResign);
  }

  newGameBtn.addEventListener("click", startNewGame);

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

  if (BoardNav) {
    BoardNav.attachBoardKeyboardNav(boardEl, {
      getSize: () => 8,
      onEscape: () => {
        if (state.setupSelectedSq !== null || state.selectedSq !== null || state.pushSourceSq !== null) {
          state.setupSelectedSq = null;
          clearSelection();
          renderAll();
        }
      },
    });
  }

  if (BoardDrag) {
    BoardDrag.attachBoardPointerDrag(boardEl, {
      pieceSelector: ".piece-token",
      canDrag: (sq) => {
        if (!canHumanInteract()) return false;
        const g = state.game;
        const p = g.board[sq];
        if (!p) return false;
        if (g.phase === "setup") {
          return p.color === g.setupTurn;
        }
        if (g.lastStepPull && g.stepsLeft >= 1) {
          const canPull = Engine.getLegalActions(g, sq).some((a) => a.kind === "finish_pull");
          if (canPull) return true;
        }
        if (state.pushSourceSq !== null && state.pushEnemySq !== null) {
          return sq === state.pushEnemySq;
        }
        return p.color === g.turn && !Engine.isFrozen(g.board, sq);
      },
      onDragStart: (sq) => {
        const g = state.game;
        if (g.phase === "setup") {
          state.setupSelectedSq = sq;
          updateTargetHighlights();
          return;
        }
        if (state.pushSourceSq !== null && sq === state.pushEnemySq) {
          updateTargetHighlights();
          return;
        }
        if (g.lastStepPull && g.stepsLeft >= 1) {
          const pullAct = Engine.getLegalActions(g, sq).find((a) => a.kind === "finish_pull");
          if (pullAct) {
            const targetBtn = boardEl.querySelector(`[data-square="${g.lastStepPull.pullerFrom}"]`);
            if (targetBtn) targetBtn.classList.add("legal-step");
            return;
          }
        }
        const p = g.board[sq];
        if (p && p.color === g.turn && !Engine.isFrozen(g.board, sq)) {
          state.selectedSq = sq;
          state.pushSourceSq = null;
          state.pushEnemySq = null;
          updateTargetHighlights();
        }
      },
      onDrop: (fromSq, toSq) => {
        if (!canHumanInteract()) return false;
        const g = state.game;
        if (g.phase === "setup") {
          const target = g.board[toSq];
          if (!target || target.color !== g.setupTurn) {
            state.setupSelectedSq = null;
            renderBoard();
            return false;
          }
          Engine.swapSetupPieces(g, fromSq, toSq);
          state.setupSelectedSq = null;
          playTone(460, 0.05, "sine");
          renderBoard();
          return true;
        }

        if (g.lastStepPull && g.stepsLeft >= 1 && toSq === g.lastStepPull.pullerFrom) {
          const pullAct = Engine.getLegalActions(g, fromSq).find((a) => a.kind === "finish_pull");
          if (pullAct) {
            executeHumanAction(pullAct);
            return true;
          }
        }

        if (state.pushSourceSq !== null && fromSq === state.pushEnemySq) {
          const pushAct = Engine.getLegalActions(g, state.pushSourceSq).find(
            (a) => a.kind === "push" && a.enemySq === state.pushEnemySq && a.enemyTo === toSq
          );
          if (pushAct) {
            executeHumanAction(pushAct);
            return true;
          }
        }

        const actions = Engine.getLegalActions(g, fromSq);
        const stepAct = actions.find((a) => a.kind === "step" && a.to === toSq);
        if (stepAct) {
          executeHumanAction(stepAct);
          return true;
        }

        const hasPushOnEnemy = actions.some((a) => a.kind === "push" && a.enemySq === toSq);
        if (hasPushOnEnemy) {
          state.pushSourceSq = fromSq;
          state.pushEnemySq = toSq;
          state.selectedSq = null;
          renderAll();
          return true;
        }

        clearSelection();
        renderAll();
        return false;
      },
      onDragCancel: () => {
        state.setupSelectedSq = null;
        if (state.pushSourceSq === null) {
          clearSelection();
        }
        renderAll();
      },
    });
  }

  if (copyLogBtn && HistoryUI && Replay && typeof Replay.formatArimaaNotation === "function") {
    copyLogBtn.addEventListener("click", () => {
      HistoryUI.copyTextWithFeedback(
        copyLogBtn,
        () => {
          if (state.replay && state.replay.entry) {
            return Replay.formatArimaaNotation(state.replay.entry);
          }
          const g = state.game;
          const moves = g.turnHistory.map((item) => `${item.turnNumber}${item.mover}: ${item.notation}`);
          if (g.turnSteps && g.turnSteps.length > 0) {
            const partial = g.turnSteps.flatMap((s) => s.notations).join(" ");
            if (partial) moves.push(`${g.turnNumber}${g.turn} (partial): ${partial}`);
          }
          const initBoardRaw =
            (g.turnHistory[0] && g.turnHistory[0].startSnap && g.turnHistory[0].startSnap.board) ||
            (g.turnSteps[0] && g.turnSteps[0].snapshot && g.turnSteps[0].snapshot.board) ||
            g.board;
          return Replay.formatArimaaNotation({
            mode: state.mode,
            difficulty: state.difficulty,
            humanSide: state.humanColor,
            winnerSide: g.winner || null,
            endReason: g.status === "win" ? (g.winReason || "win") : "playing",
            moves,
            initialBoard: initBoardRaw.map((p) => (p ? (p.color === "g" ? p.type : p.type.toLowerCase()) : null)),
            startedAt: state.startedAt,
            endedAt: Date.now(),
          });
        },
        "Log"
      );
    });
  }

  if (statsBtn && HistoryUI) {
    statsBtn.addEventListener("click", () => {
      HistoryUI.openGameModal(GAME_ID, {
        initialTab: "stats",
        onReplayOnBoard: enterReplayMode,
        onUpdate: renderAll,
      });
    });
  }

  syncSegmentedButtons("[data-mode]", "mode", state.mode);
  syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
  syncSegmentedButtons("[data-color]", "color", state.humanColor);
  syncSoundButton();

  const urlParams = new URLSearchParams(window.location.search);
  const replayParam = urlParams.get("replay");
  const modeParam = urlParams.get("mode");
  const levelParam = urlParams.get("level");
  const colorParam = urlParams.get("color");
  const hasQuickLaunch = Boolean(modeParam || levelParam || colorParam);

  const replayEntry = replayParam && Storage
    ? Storage.getHistory(GAME_ID).find((e) => e.id === replayParam)
    : null;
  if (replayEntry && enterReplayMode(replayEntry)) {
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  } else if (hasQuickLaunch) {
    if (modeParam === "ai" || modeParam === "pvp") state.mode = modeParam;
    if (levelParam && /^[1-8]$/.test(levelParam)) state.difficulty = levelParam;
    if (colorParam === "g" || colorParam === "s") state.humanColor = colorParam;
    savePreferences();
    syncSegmentedButtons("[data-mode]", "mode", state.mode);
    syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
    syncSegmentedButtons("[data-color]", "color", state.humanColor);
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    startNewGame();
  } else {
    restoreSavedOrStartNew();
  }
})();
