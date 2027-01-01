(function () {
  "use strict";

  const Engine = window.DraughtsEngine;
  const Storage = window.VaibhavStorage || null;
  const Glicko2 = window.VaibhavGlicko2 || null;
  const HistoryUI = window.VaibhavHistoryUI || null;
  const Replay = window.VaibhavReplay || null;
  const BoardNav = window.VaibhavBoardNav || null;
  const BoardDrag = window.VaibhavBoardDrag || null;
  const Clock = window.VaibhavClock || null;
  const GAME_ID = "draughts";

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
    : { variant: "international", mode: "ai", difficulty: "4", humanColor: "w", soundEnabled: true };
  const initialVariant = "international";

  const Sounds = window.VaibhavSounds || null;
  const Pieces = window.VaibhavPieces || null;

  function pieceSvg(color, isKing) {
    if (Pieces && typeof Pieces.renderDraughtsPiece === "function") {
      return Pieces.renderDraughtsPiece(color, isKing);
    }
    return "";
  }

  const state = {
    variant: initialVariant,
    game: Engine.createGame(initialVariant),
    mode: initialPrefs.mode === "pvp" ? "pvp" : "ai", // "ai" | "pvp"
    difficulty: normalizeDifficulty(initialPrefs.difficulty),
    humanColor: initialPrefs.humanColor === "w" || initialPrefs.humanColor === "b"
      ? initialPrefs.humanColor
      : Engine.getVariantConfig(initialVariant).firstTurn,
    timeControl: Clock ? Clock.normalizeTimeControl(initialPrefs.timeControl) : "off",
    flipped: false,
    selectedSq: null,
    jumpState: null, // { currentSq, stepIndex, moves }
    isAiThinking: false,
    isEngineLoading: false,
    aiTimerId: null,
    soundEnabled: initialPrefs.soundEnabled !== false,
    audioCtx: null,
    startedAt: Date.now(),
    recorded: false,
    lastRatingChange: null,
    replay: null, // { entry, timeline, player, bar, frame, index }
  };

  const controlsSectionEl = document.querySelector(".controls");
  const replayMountEl = document.getElementById("replay-mount");

  const boardEl = document.getElementById("board");
  const statusEl = document.getElementById("status");
  const ruleHintEl = document.getElementById("rule-hint");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const copyPdnBtn = document.getElementById("copy-pdn-btn");
  const topNameEl = document.getElementById("top-name");
  const bottomNameEl = document.getElementById("bottom-name");
  const topSwatchEl = document.getElementById("top-swatch");
  const bottomSwatchEl = document.getElementById("bottom-swatch");
  const topCapturedEl = document.getElementById("top-captured");
  const bottomCapturedEl = document.getElementById("bottom-captured");
  const topClockEl = document.getElementById("top-clock");
  const bottomClockEl = document.getElementById("bottom-clock");
  const topRatingEl = document.getElementById("top-rating");
  const bottomRatingEl = document.getElementById("bottom-rating");
  const playerRatingChip = document.getElementById("player-rating-chip");
  const engineRatingChip = document.getElementById("engine-rating-chip");
  const difficultyGroup = document.getElementById("difficulty-group");
  const difficultyLockNote = document.getElementById("difficulty-lock-note");
  const engineLevelBadge = document.getElementById("engine-level-badge");
  const difficultyButtons = Array.from(document.querySelectorAll("[data-difficulty]"));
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
      timeControl: state.timeControl,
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
    const variant = "international";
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
      timeControl: state.timeControl,
      clocks: matchClock ? matchClock.serialize() : null,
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
      if (g.endReason === "timeout") {
        if (state.mode === "ai") {
          return g.winner === state.humanColor
            ? `You win (${winnerLabel}) — AI ran out of time`
            : `AI wins (${winnerLabel}) — you ran out of time`;
        }
        return `${winnerLabel} wins on time`;
      }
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
      return "Draw by 25-move king rule";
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

    const entry = Storage.recordCompletedGame(GAME_ID, {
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
    if (entry && entry.ratingChange) {
      state.lastRatingChange = entry.ratingChange;
    }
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
    if (Sounds) {
      if (delay > 0) return; // avoid double-triggering paired legacy tones
      if (freq <= 280) Sounds.play("capture");
      else if (freq <= 355 && duration >= 0.12) Sounds.play("resign");
      else Sounds.play("move");
      return;
    }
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
    if (!state.soundEnabled) return;
    if (Sounds) {
      if (state.game.status === "win") {
        Sounds.play("win");
        return;
      }
      if (state.game.status !== "playing") {
        Sounds.play("draw");
        return;
      }
      if (entry.move.promotes) {
        Sounds.play("promote");
        return;
      }
      if (entry.move.captures.length > 0) {
        Sounds.play("capture");
        return;
      }
      Sounds.play("move");
      return;
    }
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
    const cfg = r ? Engine.getVariantConfig("international") : state.game.config;
    const mode = r ? r.entry.mode : state.mode;
    const humanColor = r ? r.entry.humanSide : state.humanColor;
    const first = cfg.firstTurn;
    const second = first === "w" ? "b" : "w";
    const topColor = state.flipped ? first : second;
    const bottomColor = state.flipped ? second : first;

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

  function renderPlayersAndCaptured() {
    const r = state.replay;
    const cfg = r
      ? Engine.getVariantConfig("international")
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
    renderClocks();
    renderRatings();
  }

  function renderClocks() {
    if (!topClockEl || !bottomClockEl || !Clock) return;
    if (state.replay || !matchClock || !matchClock.isEnabled()) {
      topClockEl.classList.add("hidden");
      bottomClockEl.classList.add("hidden");
      return;
    }

    const cfg = state.game.config;
    const first = cfg.firstTurn;
    const second = first === "w" ? "b" : "w";
    const topColor = state.flipped ? first : second;
    const bottomColor = state.flipped ? second : first;
    const g = state.game;
    const isTicking = g.status === "playing" && g.history.length > 0 && !(state.mode === "ai" && state.isEngineLoading);

    const updateClockEl = (el, sideColor) => {
      const ms = matchClock.getRemaining(sideColor);
      el.textContent = Clock.formatClockMs(ms);
      el.classList.remove("hidden");
      el.classList.toggle("active", isTicking && g.turn === sideColor);
      el.classList.toggle("low-time", ms > 0 && ms <= 30000);
      el.classList.toggle("flagged", ms === 0 || (g.endReason === "timeout" && g.winner !== sideColor));
    };

    updateClockEl(topClockEl, topColor);
    updateClockEl(bottomClockEl, bottomColor);
  }

  function handleTimeOut(loserColor) {
    if (state.replay || state.game.status !== "playing") return;
    if (resignConfirm) resignConfirm.reset();
    cancelPendingAi();
    state.isAiThinking = false;
    clearSelection();
    if (typeof Engine.timeoutGame === "function" && Engine.timeoutGame(state.game, loserColor)) {
      playTone(349.23, 0.14, "sine", 0);
      playTone(293.66, 0.2, "sine", 0.12);
      recordOutcomeIfNeeded();
      persistActiveGame();
      renderAll();
    }
  }

  const matchClock = Clock
    ? Clock.createMatchClock({
        sides: ["w", "b"],
        presetId: state.timeControl,
        onTick: renderClocks,
        onFlag: handleTimeOut,
      })
    : null;

  function setEngineLoading(loading) {
    state.isEngineLoading = loading;
    if (matchClock) {
      matchClock.setPaused(loading && state.mode === "ai");
    }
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
      statusEl.classList.add("status-win");
      if (g.endReason === "timeout") {
        if (state.mode === "ai") {
          statusEl.textContent =
            g.winner === state.humanColor
              ? `You win (${winnerLabel}) — AI ran out of time!`
              : `AI wins (${winnerLabel}) — you ran out of time!`;
        } else {
          statusEl.textContent = `${winnerLabel} wins on time!`;
        }
        return;
      }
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
      statusEl.textContent = "Draw by 25-move king rule";
      return;
    }

    const turnName = colorName(g.turn);
    if (state.mode === "ai" && g.turn === getAiColor()) {
      if (state.isEngineLoading) {
        statusEl.textContent = "Loading Scan 3.1 engine...";
      } else {
        statusEl.textContent = `AI (${turnName}) is thinking...`;
      }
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
          ? `<button type="button" class="replay-move-btn${activeIdx === i + 1 ? " active" : ""}" data-replay-ply="${i + 1}">${escapeHtml(moves[i])}</button>`
          : `<span class="move-san"></span>`;
        const m2 = moves[i + 1]
          ? `<button type="button" class="replay-move-btn${activeIdx === i + 2 ? " active" : ""}" data-replay-ply="${i + 2}">${escapeHtml(moves[i + 1])}</button>`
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
        `<li class="move-row"><span class="move-num">${moveNum}.</span><span class="move-san">${escapeHtml(m1)}</span><span class="move-san">${escapeHtml(m2)}</span></li>`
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
      ? Engine.getVariantConfig("international")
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

    const focusedSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;
    boardEl.dataset.pieceTheme = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
    boardEl.innerHTML = "";

    for (let visualRow = 0; visualRow < size; visualRow += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = "board-row";
      rowEl.setAttribute("role", "row");

      for (let visualCol = 0; visualCol < size; visualCol += 1) {
        const row = state.flipped ? size - 1 - visualRow : visualRow;
        const col = state.flipped ? size - 1 - visualCol : visualCol;
        const sq = Engine.coordsToSquare(row, col, size);
        const dark = Engine.isDarkSquare(row, col);

        let piece = board[sq];
        if (!r && state.jumpState) {
          if (sq === pendingLandSq) {
            piece = board[pendingOriginSq];
          } else if (sq === pendingOriginSq) {
            piece = null;
          }
        }

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `square ${dark ? "dark" : "light"}`;
        btn.setAttribute("role", "gridcell");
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
          numSpan.setAttribute("aria-hidden", "true");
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
          btn.appendChild(pieceWrap);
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

  function isDifficultyLocked() {
    return state.game.status === "playing" && state.game.history.length > 0;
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
      undoBtn.disabled = true;
      resignBtn.disabled = true;
      return;
    }

    if (controlsSectionEl) controlsSectionEl.classList.remove("hidden");
    if (state.mode === "ai") {
      difficultyGroup.classList.remove("hidden");
      colorGroup.classList.remove("hidden");
      if (engineLevelBadge) {
        const engName = "Scan 3.1";
        engineLevelBadge.classList.toggle("loading", state.isEngineLoading);
        if (state.isEngineLoading) {
          engineLevelBadge.textContent = `${engName} • Loading…`;
        } else {
          engineLevelBadge.textContent =
            state.difficulty === "8" ? `${engName} • Max` : `${engName} • Lvl ${state.difficulty}`;
        }
      }
      syncDifficultyLock();
    } else {
      difficultyGroup.classList.add("hidden");
      colorGroup.classList.add("hidden");
    }

    const minUndo = state.mode === "ai" && state.humanColor !== state.game.config.firstTurn ? 2 : 1;
    const canUndo =
      !state.isAiThinking &&
      state.game.status === "playing" &&
      (state.jumpState !== null || state.game.history.length >= minUndo);
    undoBtn.disabled = !canUndo;
    resignBtn.disabled = state.game.status !== "playing" || state.game.history.length === 0;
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
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) {
      return;
    }
    if (resignConfirm) resignConfirm.reset();
    clearSelection();
    const moverColor = state.game.turn;
    const entry = Engine.makeMove(state.game, move, true);
    if (matchClock && matchClock.isEnabled()) {
      if (state.game.status === "playing") {
        if (!matchClock.onMoveComplete(moverColor, state.game.turn, true)) {
          return;
        }
      } else {
        matchClock.stop();
      }
    }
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

  const SCAN_LEVELS = {
    "1": { depth: 1, time: 0.05 },
    "2": { depth: 2, time: 0.08 },
    "3": { depth: 4, time: 0.14 },
    "4": { depth: 6, time: 0.22 },
    "5": { depth: 8, time: 0.35 },
    "6": { depth: 10, time: 0.55 },
    "7": { depth: 13, time: 0.90 },
    "8": { depth: 0, time: 1.40 },
  };

  let aiWorker = null;
  let aiWorkerFailed = false;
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
          setEngineLoading(m.state === "loading");
          renderStatus();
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
        setEngineLoading(false);
        renderStatus();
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
      aiPending.set(id, { resolve, reject });
      worker.postMessage({ id, ...payload });
    });
  }

  function gameToScanHubPos(game) {
    let out = game.turn === "w" ? "W" : "B";
    for (let sq = 0; sq < 100; sq += 1) {
      const r = Math.floor(sq / 10);
      const c = sq % 10;
      if ((r + c) % 2 !== 1) continue;
      const p = game.board[sq];
      if (!p) out += "e";
      else if (p.color === "w") out += p.king ? "W" : "w";
      else out += p.king ? "B" : "b";
    }
    return out;
  }

  async function queryScanMove(game, levelKey, seq) {
    const cfg = SCAN_LEVELS[levelKey] || SCAN_LEVELS["4"];
    const hubPos = gameToScanHubPos(game);
    const res = await callWorker({
      type: "search_scan",
      hubPos,
      depth: cfg.depth,
      time: cfg.time,
    });
    if (seq !== aiSearchSeq || !res || !res.hubMove) return null;

    const legal = Engine.getLegalMoves(game);
    const str = res.hubMove;
    if (str.includes("-")) {
      const [fromNum, toNum] = str.split("-").map(Number);
      return (
        legal.find(
          (m) =>
            m.captures.length === 0 &&
            Engine.squareNumber(m.from) === fromNum &&
            Engine.squareNumber(m.to) === toNum
        ) || null
      );
    }
    if (str.includes("x")) {
      const parts = str.split("x").map(Number);
      const fromNum = parts[0];
      const toNum = parts[1];
      const capNums = parts.slice(2).sort((a, b) => a - b);
      const matches = legal.filter(
        (m) =>
          m.captures.length === capNums.length &&
          Engine.squareNumber(m.from) === fromNum &&
          Engine.squareNumber(m.to) === toNum
      );
      if (matches.length === 1) return matches[0];
      const exactCap = matches.find((m) => {
        const mCaps = m.captures.map(Engine.squareNumber).sort((a, b) => a - b);
        return mCaps.every((n, i) => n === capNums[i]);
      });
      return exactCap || matches[0] || null;
    }
    return null;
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
    setEngineLoading(false);
    for (const p of aiPending.values()) {
      p.reject(new Error("Cancelled"));
    }
    aiPending.clear();
  }

  function cancelPendingAi() {
    aiSearchSeq += 1;
    clearTimeout(state.aiTimerId);
    if (aiPending.size > 0) {
      terminateAiWorker();
    }
  }

  function scheduleAiIfNeeded() {
    if (
      state.replay ||
      state.mode !== "ai" ||
      state.game.status !== "playing" ||
      state.game.turn !== getAiColor()
    ) {
      state.isAiThinking = false;
      renderControls();
      return;
    }

    cancelPendingAi();
    state.isAiThinking = true;
    renderStatus();
    renderRuleHint();
    renderControls();
    const mySeq = aiSearchSeq;
    const levelKey = state.difficulty;

    state.aiTimerId = setTimeout(async () => {
      if (mySeq !== aiSearchSeq) return;
      let move = null;
      const legal = Engine.getLegalMoves(state.game);
      if (legal.length === 1) {
        move = legal[0];
      } else {
        try {
          move = await queryScanMove(state.game, levelKey, mySeq);
        } catch {
          // Fallback to built-in JS engine (e.g. file:// protocol)
        }
      }
      if (mySeq !== aiSearchSeq) return;
      if (!move) {
        move = Engine.chooseAiMove(state.game, levelKey);
      }
      state.isAiThinking = false;
      if (move) {
        executeMove(move);
      } else {
        renderAll();
      }
    }, 120);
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
    if (matchClock) matchClock.stop();
    state.isAiThinking = false;
    clearSelection();
    if (state.replay && state.replay.player) {
      state.replay.player.destroy();
    }

    const cfg = Engine.getVariantConfig("international");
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
    if (resignConfirm) resignConfirm.reset();
    if (HistoryUI && typeof HistoryUI.resetCopyFeedback === "function") {
      HistoryUI.resetCopyFeedback(copyPdnBtn, "PDN");
    }
    cancelPendingAi();
    state.isAiThinking = false;
    clearSelection();
    state.game = Engine.createGame(state.variant);
    if (matchClock) {
      matchClock.setPreset(state.timeControl);
      if (state.mode !== "ai") matchClock.setPaused(false);
    }
    updateColorPickerLabels();
    state.flipped = state.mode === "ai" && state.humanColor !== state.game.config.firstTurn;
    state.startedAt = Date.now();
    state.recorded = false;
    state.lastRatingChange = null;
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
    soundIconEl.innerHTML = state.soundEnabled
      ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
      : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  }

  function restoreSavedOrStartNew() {
    const saved = Storage ? Storage.getActiveGame(GAME_ID) : null;
    if (
      saved &&
      !saved.isFinished &&
      saved.game &&
      saved.game.status === "playing" &&
      saved.variant === "international" &&
      Array.isArray(saved.game.board) &&
      saved.game.board.length === 100 &&
      Array.isArray(saved.game.history) &&
      saved.game.history.length > 0
    ) {
      state.variant = "international";
      state.mode = saved.mode === "pvp" ? "pvp" : "ai";
      state.difficulty = normalizeDifficulty(saved.difficulty);
      state.humanColor = saved.humanColor === "w" || saved.humanColor === "b"
        ? saved.humanColor
        : Engine.getVariantConfig(state.variant).firstTurn;
      state.timeControl = Clock
        ? Clock.normalizeTimeControl(saved.timeControl || state.timeControl)
        : "off";
      state.flipped = Boolean(saved.flipped);
      state.startedAt = Number.isFinite(saved.startedAt) ? saved.startedAt : Date.now();
      state.recorded = Boolean(saved.recorded);
      state.game = deserializeGame(saved.game);
      if (matchClock) {
        if (saved.clocks && saved.clocks.timeControl === state.timeControl) {
          matchClock.restore(saved.clocks);
        } else {
          matchClock.setPreset(state.timeControl);
        }
        if (state.game.status === "playing" && state.game.history.length > 0 && matchClock.isEnabled()) {
          matchClock.resumeTurn(state.game.turn);
          if (state.mode === "ai" && state.game.turn !== state.humanColor) {
            matchClock.setPaused(true);
          }
        }
      }

      syncSegmentedButtons("[data-mode]", "mode", state.mode);
      syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
      syncSegmentedButtons("[data-clock]", "clock", state.timeControl);
      updateColorPickerLabels();
      renderAll();
      scheduleAiIfNeeded();
      return;
    }

    startNewGame();
  }

  function cancelJumpOrUndo() {
    if (state.isAiThinking || state.game.status !== "playing") return;

    if (state.jumpState) {
      clearSelection();
      renderAll();
      return;
    }

    const minUndo = state.mode === "ai" && state.humanColor !== state.game.config.firstTurn ? 2 : 1;
    if (state.game.history.length < minUndo) return;
    if (resignConfirm) resignConfirm.reset();
    clearSelection();

    if (state.mode === "ai") {
      Engine.undoMove(state.game, true);
      if (state.game.turn !== state.humanColor && state.game.history.length > 0) {
        Engine.undoMove(state.game, true);
      }
    } else {
      Engine.undoMove(state.game, true);
    }

    if (matchClock && matchClock.isEnabled()) {
      if (state.game.history.length === 0) {
        matchClock.setPreset(state.timeControl);
      } else if (state.game.status === "playing") {
        matchClock.resumeTurn(state.game.turn);
      }
    }
    persistActiveGame();
    renderAll();
    scheduleAiIfNeeded();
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
    if (state.game.history.length === 0) {
      scheduleAiIfNeeded();
    }
  }, isDifficultyLocked);
  bindSegmented("[data-color]", "color", "humanColor", startNewGame);
  bindSegmented("[data-clock]", "clock", "timeControl", () => {
    if (state.game.history.length === 0 && state.game.status === "playing" && !state.replay) {
      if (matchClock) matchClock.setPreset(state.timeControl);
      persistActiveGame();
      renderAll();
    } else {
      startNewGame();
    }
  });

  undoBtn.addEventListener("click", cancelJumpOrUndo);

  flipBtn.addEventListener("click", () => {
    state.flipped = !state.flipped;
    persistActiveGame();
    renderAll();
  });

  function performResign() {
    if (state.game.status !== "playing" || state.game.history.length === 0) return;
    cancelPendingAi();
    if (matchClock) matchClock.stop();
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
      getSize: () => (state.replay && state.replay.frame && state.replay.frame.board ? state.replay.frame.board.size : state.game.config.size),
      onEscape: () => {
        if (state.jumpState) {
          cancelJumpOrUndo();
        } else if (state.selectedSq !== null) {
          clearSelection();
          renderBoard();
        }
      },
    });
  }

  if (BoardDrag) {
    BoardDrag.attachBoardPointerDrag(boardEl, {
      canDrag: (sq) => {
        if (!canHumanAct()) return false;
        if (state.jumpState) return sq === state.jumpState.currentSq;
        return Engine.getLegalMoves(state.game, sq).length > 0;
      },
      onDragStart: (sq) => {
        if (!state.jumpState && state.selectedSq !== sq) {
          state.selectedSq = sq;
          updateTargetHighlights();
        }
      },
      onDrop: (fromSq, toSq) => {
        if (!canHumanAct() || !advanceStep(fromSq, toSq)) {
          if (!state.jumpState) clearSelection();
          renderBoard();
          return false;
        }
        return true;
      },
      onDragCancel: () => {
        if (!state.jumpState) clearSelection();
        renderBoard();
      },
    });
  }

  if (copyPdnBtn && HistoryUI && Replay) {
    copyPdnBtn.addEventListener("click", () => {
      HistoryUI.copyTextWithFeedback(
        copyPdnBtn,
        () => {
          if (state.replay && state.replay.entry) {
            return Replay.formatDraughtsPdn(state.replay.entry);
          }
          const g = state.game;
          return Replay.formatDraughtsPdn({
            variant: g.variant,
            mode: state.mode,
            difficulty: state.difficulty,
            humanSide: state.humanColor,
            winnerSide: g.winner || null,
            endReason: g.endReason || g.status,
            moves: g.history.map((h) => h.notation),
            startedAt: state.startedAt,
            endedAt: Date.now(),
          });
        },
        "PDN"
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
  syncSegmentedButtons("[data-clock]", "clock", state.timeControl);
  syncSoundButton();

  const urlParams = new URLSearchParams(window.location.search);
  const replayParam = urlParams.get("replay");
  const modeParam = urlParams.get("mode");
  const clockParam = urlParams.get("clock");
  const levelParam = urlParams.get("level");
  const colorParam = urlParams.get("color");
  const hasQuickLaunch = Boolean(modeParam || clockParam || levelParam || colorParam);

  const replayEntry = replayParam && Storage
    ? Storage.getHistory(GAME_ID).find((e) => e.id === replayParam)
    : null;
  if (replayEntry && enterReplayMode(replayEntry)) {
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  } else if (hasQuickLaunch) {
    if (modeParam === "ai" || modeParam === "pvp") state.mode = modeParam;
    if (clockParam && Clock) state.timeControl = Clock.normalizeTimeControl(clockParam.trim().replace(/\s+/g, "+"));
    if (levelParam && /^[1-8]$/.test(levelParam)) state.difficulty = levelParam;
    if (colorParam === "w" || colorParam === "b") state.humanColor = colorParam;
    savePreferences();
    syncSegmentedButtons("[data-mode]", "mode", state.mode);
    syncSegmentedButtons("[data-difficulty]", "difficulty", state.difficulty);
    syncSegmentedButtons("[data-color]", "color", state.humanColor);
    syncSegmentedButtons("[data-clock]", "clock", state.timeControl);
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    startNewGame();
  } else {
    restoreSavedOrStartNew();
  }

  document.addEventListener("vaibhav:piece-theme-change", (e) => {
    if (!e.detail || e.detail.gameId === GAME_ID) renderAll();
  });
})();
