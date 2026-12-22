(function () {
  "use strict";

  const Engine = window.ChessEngine;
  const Storage = window.VaibhavStorage || null;
  const Glicko2 = window.VaibhavGlicko2 || null;
  const HistoryUI = window.VaibhavHistoryUI || null;
  const Replay = window.VaibhavReplay || null;
  const BoardNav = window.VaibhavBoardNav || null;
  const BoardDrag = window.VaibhavBoardDrag || null;
  const Clock = window.VaibhavClock || null;
  const GAME_ID = "chess";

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
    : { mode: "ai", difficulty: "4", humanColor: "w", soundEnabled: true };

  // Crisp cburnett-authentic Staunton SVG paths (45x45 viewBox), matching lichess.org.
  function pieceSvg(color, type) {
    const fill = color === "w" ? "#ffffff" : "#000000";
    const stroke = "#000000";
    const innerStroke = color === "w" ? "#000000" : "#ececec";

    const shapes = {
      P: `<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${fill}" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round"/>`,
      R: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
            <path d="M34 14l-3 3H14l-3-3"/>
            <path d="M31 17v12.5H14V17"/>
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
            <path d="M11 14h23" fill="none" stroke="${innerStroke}"/>
          </g>`,
      N: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/>
            <circle cx="15" cy="15.5" r="0.8" fill="${innerStroke}" stroke="none"/>
          </g>`,
      B: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/>
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
            <circle cx="22.5" cy="8" r="2.5"/>
            <path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="${innerStroke}"/>
          </g>`,
      Q: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="6" cy="12" r="2.5"/>
            <circle cx="14" cy="9" r="2.5"/>
            <circle cx="22.5" cy="8" r="2.5"/>
            <circle cx="31" cy="9" r="2.5"/>
            <circle cx="39" cy="12" r="2.5"/>
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-13.5V25L7 14l2 12z"/>
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
          </g>`,
      K: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22.5 11.63V6M20 8h5" fill="none" stroke="${stroke}" stroke-width="1.8"/>
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/>
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/>
            <path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke="${innerStroke}"/>
          </g>`,
    };

    return `<svg viewBox="0 0 45 45" aria-hidden="true">${shapes[type] || ""}</svg>`;
  }

  const PIECE_SORT_ORDER = { Q: 0, R: 1, B: 2, N: 3, P: 4 };
  const MATERIAL_POINTS = { P: 1, N: 3, B: 3, R: 5, Q: 9 };

  const state = {
    game: Engine.createGame(),
    mode: initialPrefs.mode === "pvp" ? "pvp" : "ai", // "ai" | "pvp"
    difficulty: normalizeDifficulty(initialPrefs.difficulty),
    humanColor: initialPrefs.humanColor === "b" ? "b" : "w", // "w" | "b"
    timeControl: Clock ? Clock.normalizeTimeControl(initialPrefs.timeControl) : "off",
    flipped: false,
    selectedSquare: null,
    legalMovesForSelected: [],
    pendingPromotion: null, // { from, to, moves }
    isAiThinking: false,
    isEngineLoading: false,
    aiTimerId: null,
    soundEnabled: initialPrefs.soundEnabled !== false,
    audioCtx: null,
    startedAt: Date.now(),
    recorded: false,
    lastRatingChange: null,
    replay: null,
    viewPly: null, // null = live position; number = reviewing ply 0..history.length
  };

  let promoReturnFocusSq = null;

  const controlsSectionEl = document.querySelector(".controls");
  const replayMountEl = document.getElementById("replay-mount");

  const boardEl = document.getElementById("board");
  const boardRanksEl = document.getElementById("board-ranks");
  const boardFilesEl = document.getElementById("board-files");
  const statusEl = document.getElementById("status");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const copyFenBtn = document.getElementById("copy-fen-btn");
  const copyPgnBtn = document.getElementById("copy-pgn-btn");
  const navFirstBtn = document.getElementById("nav-first-btn");
  const navPrevBtn = document.getElementById("nav-prev-btn");
  const navNextBtn = document.getElementById("nav-next-btn");
  const navLastBtn = document.getElementById("nav-last-btn");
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
      mode: state.mode,
      difficulty: state.difficulty,
      humanColor: state.humanColor,
      timeControl: state.timeControl,
      soundEnabled: state.soundEnabled,
    });
  }

  function persistActiveGame() {
    if (!Storage || state.replay) return;
    const g = state.game;
    Storage.saveActiveGame(GAME_ID, {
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
      game: g,
      savedAt: Date.now(),
    });
  }

  function buildResultSummary(g) {
    if (g.status === "checkmate") {
      const winnerLabel = g.winner === "w" ? "White" : "Black";
      if (state.mode === "ai") {
        return g.winner === state.humanColor
          ? `Checkmate — You win (${winnerLabel})`
          : `Checkmate — AI wins (${winnerLabel})`;
      }
      return `Checkmate — ${winnerLabel} wins`;
    }
    if (g.status === "resigned") {
      const winnerLabel = g.winner === "w" ? "White" : "Black";
      const loserLabel = g.winner === "w" ? "Black" : "White";
      if (state.mode === "ai") {
        return g.winner === state.humanColor
          ? `You win (${winnerLabel}) — AI resigned`
          : `AI wins (${winnerLabel}) — you resigned`;
      }
      return `${winnerLabel} wins — ${loserLabel} resigned`;
    }
    if (g.status === "timeout") {
      const winnerLabel = g.winner === "w" ? "White" : "Black";
      if (state.mode === "ai") {
        return g.winner === state.humanColor
          ? `You win (${winnerLabel}) — AI ran out of time`
          : `AI wins (${winnerLabel}) — you ran out of time`;
      }
      return `${winnerLabel} wins on time`;
    }
    if (g.status === "stalemate") return "Draw by stalemate";
    if (g.status === "draw_material") return "Draw — insufficient material";
    if (g.status === "draw_fifty") return "Draw by 50-move rule";
    if (g.status === "draw_repetition") return "Draw by threefold repetition";
    return "Game finished";
  }

  function recordOutcomeIfNeeded() {
    const g = state.game;
    if (!Storage || state.recorded || g.status === "playing") return;
    state.recorded = true;

    let outcomeForUser = "draw";
    if (g.winner) {
      if (state.mode === "ai") {
        outcomeForUser = g.winner === state.humanColor ? "win" : "loss";
      } else {
        outcomeForUser = g.winner === "w" ? "p1_win" : "p2_win";
      }
    }

    const entry = Storage.recordCompletedGame(GAME_ID, {
      mode: state.mode,
      difficulty: state.mode === "ai" ? state.difficulty : null,
      humanSide: state.mode === "ai" ? state.humanColor : null,
      winnerSide: g.winner || null,
      firstPlayerSide: "w",
      outcomeForUser,
      endReason: g.status === "resigned" ? "resignation" : g.status,
      resultLabel: buildResultSummary(g),
      moveCount: g.history.length,
      moves: g.history.map((h) => h.san),
      finalBoard: g.board.map((p) => (p ? p.color + p.type : null)),
      startedAt: state.startedAt,
      endedAt: Date.now(),
    });
    if (entry && entry.ratingChange) {
      state.lastRatingChange = entry.ratingChange;
    }
  }
  const promoModal = document.getElementById("promo-modal");
  const promoChoicesEl = document.getElementById("promo-choices");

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
    if (state.game.status === "checkmate") {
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
    if (state.game.inCheck) {
      playTone(620, 0.11, "triangle", 0);
      playTone(780, 0.12, "triangle", 0.08);
      return;
    }
    if (entry.move.captured) {
      playTone(280, 0.09, "triangle", 0);
      return;
    }
    if (entry.move.isCastle) {
      playTone(420, 0.08, "sine", 0);
      playTone(520, 0.09, "sine", 0.07);
      return;
    }
    playTone(390, 0.06, "sine", 0);
  }

  function getAiColor() {
    return state.humanColor === "w" ? "b" : "w";
  }

  function getLiveDisplaySnapshot() {
    const g = state.game;
    const total = g.history.length;
    if (state.viewPly === null || state.viewPly >= total) {
      return {
        board: g.board,
        inCheck: g.inCheck,
        turn: g.turn,
        lastFrom: total > 0 ? g.history[total - 1].move.from : -1,
        lastTo: total > 0 ? g.history[total - 1].move.to : -1,
        captured: g.captured,
        isViewingPast: false,
        ply: total,
      };
    }

    const clamped = Math.max(0, state.viewPly);
    const sim = Engine.createGame(g.startFen || Engine.START_FEN);
    for (let i = 0; i < clamped; i += 1) {
      const m = g.history[i].move;
      const legal = Engine.getLegalMoves(sim, m.from).find(
        (lm) => lm.to === m.to && (lm.promotion || null) === (m.promotion || null)
      );
      if (!legal) break;
      Engine.makeMove(sim, legal, true);
    }
    const lastEntry = clamped > 0 ? g.history[clamped - 1] : null;
    return {
      board: sim.board,
      inCheck: sim.inCheck,
      turn: sim.turn,
      lastFrom: lastEntry ? lastEntry.move.from : -1,
      lastTo: lastEntry ? lastEntry.move.to : -1,
      captured: sim.captured,
      isViewingPast: clamped < total,
      ply: clamped,
    };
  }

  function setViewPly(ply) {
    if (state.replay) return;
    const total = state.game.history.length;
    if (ply === null || ply >= total) {
      state.viewPly = null;
    } else {
      state.viewPly = Math.max(0, ply);
      clearSelection();
    }
    renderAll();
  }

  function canHumanAct() {
    if (state.replay || state.game.status !== "playing" || state.isAiThinking || state.pendingPromotion) {
      return false;
    }
    if (state.viewPly !== null && state.viewPly < state.game.history.length) {
      return false;
    }
    if (state.mode === "ai" && state.game.turn !== state.humanColor) {
      return false;
    }
    return true;
  }

  function clearSelection() {
    state.selectedSquare = null;
    state.legalMovesForSelected = [];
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
    const topColor = state.flipped ? "w" : "b";
    const bottomColor = state.flipped ? "b" : "w";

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
    const mode = r ? r.entry.mode : state.mode;
    const humanColor = r ? r.entry.humanSide : state.humanColor;
    const liveSnap = !r ? getLiveDisplaySnapshot() : null;
    const captured = r && r.frame && r.frame.captured ? r.frame.captured : liveSnap.captured;

    const topColor = state.flipped ? "w" : "b";
    const bottomColor = state.flipped ? "b" : "w";

    const labelFor = (color) => {
      const name = color === "w" ? "White" : "Black";
      if (mode === "ai") {
        return color === humanColor ? `You (${name})` : `AI (${name})`;
      }
      return `Player (${name})`;
    };

    topNameEl.textContent = labelFor(topColor);
    bottomNameEl.textContent = labelFor(bottomColor);
    topSwatchEl.className = `player-swatch ${topColor === "w" ? "swatch-white" : "swatch-black"}`;
    bottomSwatchEl.className = `player-swatch ${bottomColor === "w" ? "swatch-white" : "swatch-black"}`;

    const calcPoints = (arr) => arr.reduce((sum, t) => sum + (MATERIAL_POINTS[t] || 0), 0);
    const wPts = calcPoints(captured.w);
    const bPts = calcPoints(captured.b);

    const renderCap = (el, sideColor) => {
      const pieces = [...captured[sideColor]].sort(
        (a, b) => PIECE_SORT_ORDER[a] - PIECE_SORT_ORDER[b]
      );
      const victimColor = sideColor === "w" ? "b" : "w";
      const adv = sideColor === "w" ? wPts - bPts : bPts - wPts;

      el.innerHTML = pieces
        .map((t) => `<span class="captured-piece">${pieceSvg(victimColor, t)}</span>`)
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

    const topColor = state.flipped ? "w" : "b";
    const bottomColor = state.flipped ? "b" : "w";
    const g = state.game;
    const isTicking = g.status === "playing" && g.history.length > 0 && !(state.mode === "ai" && state.isEngineLoading);

    const updateClockEl = (el, sideColor) => {
      const ms = matchClock.getRemaining(sideColor);
      el.textContent = Clock.formatClockMs(ms);
      el.classList.remove("hidden");
      el.classList.toggle("active", isTicking && g.turn === sideColor);
      el.classList.toggle("low-time", ms > 0 && ms <= 30000);
      el.classList.toggle("flagged", ms === 0 || (g.status === "timeout" && g.winner !== sideColor));
    };

    updateClockEl(topClockEl, topColor);
    updateClockEl(bottomClockEl, bottomColor);
  }

  function handleTimeOut(loserColor) {
    if (state.replay || state.game.status !== "playing") return;
    if (resignConfirm) resignConfirm.reset();
    cancelPendingAi();
    state.isAiThinking = false;
    state.pendingPromotion = null;
    promoModal.classList.add("hidden");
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
      statusEl.classList.remove("status-check", "status-win");
      statusEl.textContent = state.replay.entry.resultLabel || "Saved Game Replay";
      return;
    }

    const g = state.game;
    statusEl.classList.remove("status-check", "status-win");

    if (g.status === "checkmate") {
      const winnerLabel = g.winner === "w" ? "White" : "Black";
      statusEl.classList.add("status-win");
      if (state.mode === "ai") {
        statusEl.textContent =
          g.winner === state.humanColor
            ? `Checkmate — You win (${winnerLabel})!`
            : `Checkmate — AI wins (${winnerLabel})!`;
      } else {
        statusEl.textContent = `Checkmate — ${winnerLabel} wins!`;
      }
      return;
    }

    if (g.status === "resigned") {
      const winnerLabel = g.winner === "w" ? "White" : "Black";
      const loserLabel = g.winner === "w" ? "Black" : "White";
      statusEl.classList.add("status-win");
      if (state.mode === "ai") {
        statusEl.textContent =
          g.winner === state.humanColor
            ? `You win (${winnerLabel}) — AI resigned!`
            : `AI wins (${winnerLabel}) — you resigned!`;
      } else {
        statusEl.textContent = `${winnerLabel} wins — ${loserLabel} resigned!`;
      }
      return;
    }

    if (g.status === "timeout") {
      const winnerLabel = g.winner === "w" ? "White" : "Black";
      statusEl.classList.add("status-win");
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

    if (g.status === "stalemate") {
      statusEl.textContent = "Draw by stalemate";
      return;
    }
    if (g.status === "draw_material") {
      statusEl.textContent = "Draw — insufficient material";
      return;
    }
    if (g.status === "draw_fifty") {
      statusEl.textContent = "Draw by 50-move rule";
      return;
    }
    if (g.status === "draw_repetition") {
      statusEl.textContent = "Draw by threefold repetition";
      return;
    }

    const turnName = g.turn === "w" ? "White" : "Black";
    if (g.inCheck) {
      statusEl.classList.add("status-check");
    }

    if (state.mode === "ai" && g.turn === getAiColor()) {
      if (state.isEngineLoading) {
        statusEl.textContent = "Loading Stockfish 19 engine...";
      } else {
        statusEl.textContent = g.inCheck
          ? `AI (${turnName}) is in check...`
          : `AI (${turnName}) is thinking...`;
      }
    } else {
      statusEl.textContent = g.inCheck
        ? `${turnName} to move — Check!`
        : `${turnName} to move`;
    }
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
    const activePly = state.viewPly !== null ? state.viewPly : hist.length;

    if (navFirstBtn) navFirstBtn.disabled = hist.length === 0 || activePly <= 0;
    if (navPrevBtn) navPrevBtn.disabled = hist.length === 0 || activePly <= 0;
    if (navNextBtn) navNextBtn.disabled = hist.length === 0 || activePly >= hist.length;
    if (navLastBtn) navLastBtn.disabled = hist.length === 0 || activePly >= hist.length;

    if (hist.length === 0) {
      moveListEl.innerHTML = `<li class="move-empty">No moves yet</li>`;
      return;
    }

    const rows = [];
    for (let i = 0; i < hist.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const whiteSan = hist[i]?.san || "";
      const blackSan = hist[i + 1]?.san || "";
      const wCell = whiteSan
        ? `<button type="button" class="move-san-btn${activePly === i + 1 ? " active" : ""}" data-live-ply="${i + 1}">${escapeHtml(whiteSan)}</button>`
        : `<span class="move-san"></span>`;
      const bCell = blackSan
        ? `<button type="button" class="move-san-btn${activePly === i + 2 ? " active" : ""}" data-live-ply="${i + 2}">${escapeHtml(blackSan)}</button>`
        : `<span class="move-san"></span>`;
      rows.push(`<li class="move-row"><span class="move-num">${moveNum}.</span>${wCell}${bCell}</li>`);
    }
    moveListEl.innerHTML = rows.join("");
    moveListEl.querySelectorAll(".move-san-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setViewPly(Number(btn.dataset.livePly));
      });
    });
    const activeBtn = moveListEl.querySelector(".move-san-btn.active");
    if (activeBtn) {
      activeBtn.scrollIntoView({ block: "nearest" });
    } else {
      moveListEl.scrollTop = moveListEl.scrollHeight;
    }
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

  function updateTargetHighlights() {
    const r = state.replay;
    const g = state.game;
    const lastEntry = !r ? (g.history[g.history.length - 1] || null) : null;
    const lastFrom = lastEntry ? lastEntry.move.from : -1;
    const lastTo = lastEntry ? lastEntry.move.to : -1;
    const legalTargets = new Set(state.legalMovesForSelected.map((m) => m.to));

    boardEl.querySelectorAll(".square").forEach((btn) => {
      const sq = Number(btn.dataset.square);
      const piece = g.board[sq];
      btn.classList.remove("selected", "last-move", "legal-empty", "legal-capture");
      if (sq === state.selectedSquare) {
        btn.classList.add("selected");
      } else if (sq === lastFrom || sq === lastTo) {
        btn.classList.add("last-move");
      }
      if (legalTargets.has(sq)) {
        btn.classList.add(piece ? "legal-capture" : "legal-empty");
      }
    });
  }

  function renderBoard() {
    const r = state.replay;
    const g = state.game;
    const liveSnap = !r ? getLiveDisplaySnapshot() : null;
    const board = r && r.frame && r.frame.fullBoard ? r.frame.fullBoard : liveSnap.board;
    const inCheck = r && r.frame ? Boolean(r.frame.inCheck) : liveSnap.inCheck;
    const turn = r && r.frame ? r.frame.turn : liveSnap.turn;
    const hiSet = new Set(r && r.frame ? r.frame.highlightSquares : []);
    const lastFrom = !r ? liveSnap.lastFrom : -1;
    const lastTo = !r ? liveSnap.lastTo : -1;
    const legalTargets = new Set(state.legalMovesForSelected.map((m) => m.to));
    const humanTurn = canHumanAct();
    const focusedSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;

    renderBoardCoords();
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

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `square ${isDark ? "dark" : "light"}`;
        btn.setAttribute("role", "gridcell");
        btn.dataset.square = String(sq);

        const sqLabel = Engine.squareName(sq);
        const pieceName = piece ? ((Engine.PIECE_NAMES && Engine.PIECE_NAMES[piece.type]) || piece.type) : "";
        const pieceLabel = piece
          ? `${piece.color === "w" ? "White" : "Black"} ${pieceName}`
          : "empty";
        btn.setAttribute("aria-label", `${sqLabel}, ${pieceLabel}`);

        if (sq === state.selectedSquare) {
          btn.classList.add("selected");
        } else if (r ? hiSet.has(sq) : (sq === lastFrom || sq === lastTo)) {
          btn.classList.add("last-move");
        }

        if (inCheck && piece && piece.type === "K" && piece.color === turn) {
          btn.classList.add("in-check");
        }

        if (legalTargets.has(sq)) {
          btn.classList.add(piece ? "legal-capture" : "legal-empty");
        }

        // Authentic Lichess inside-square coordinates
        if (visualCol === 0) {
          const rankLbl = document.createElement("span");
          rankLbl.className = "coord-in coord-rank";
          rankLbl.setAttribute("aria-hidden", "true");
          rankLbl.textContent = String(8 - row);
          btn.appendChild(rankLbl);
        }
        if (visualRow === 7) {
          const fileLbl = document.createElement("span");
          fileLbl.className = "coord-in coord-file";
          fileLbl.setAttribute("aria-hidden", "true");
          fileLbl.textContent = Engine.FILES[col];
          btn.appendChild(fileLbl);
        }

        if (piece) {
          const pieceWrap = document.createElement("div");
          const movable = humanTurn && piece.color === g.turn;
          pieceWrap.className = `piece${movable ? " movable" : ""}`;
          pieceWrap.innerHTML = pieceSvg(piece.color, piece.type);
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
      if (navFirstBtn) navFirstBtn.disabled = true;
      if (navPrevBtn) navPrevBtn.disabled = true;
      if (navNextBtn) navNextBtn.disabled = true;
      if (navLastBtn) navLastBtn.disabled = true;
      undoBtn.disabled = true;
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
          engineLevelBadge.textContent =
            sfDownloadProgress !== null && sfDownloadProgress < 100
              ? `Stockfish 19 • ${sfDownloadProgress}%`
              : "Stockfish 19 • Loading…";
        } else {
          engineLevelBadge.textContent =
            state.difficulty === "8" ? "Stockfish 19 • Max" : `Stockfish 19 • Lvl ${state.difficulty}`;
        }
      }
      syncDifficultyLock();
    } else {
      difficultyGroup.classList.add("hidden");
      colorGroup.classList.add("hidden");
    }

    const minUndo = state.mode === "ai" && state.humanColor === "b" ? 2 : 1;
    undoBtn.disabled =
      state.isAiThinking ||
      state.game.status !== "playing" ||
      state.game.history.length < minUndo;
    resignBtn.disabled = state.game.status !== "playing" || state.game.history.length === 0;
  }

  function renderAll() {
    renderBoard();
    renderPlayersAndCaptured();
    renderStatus();
    renderHistory();
    renderControls();
  }

  function executeMove(move) {
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) {
      return;
    }
    if (resignConfirm) resignConfirm.reset();
    state.viewPly = null;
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

  function openPromotionPicker(moves) {
    state.pendingPromotion = moves;
    const activeSqEl = document.activeElement && document.activeElement.closest
      ? document.activeElement.closest("[data-square]")
      : null;
    promoReturnFocusSq = activeSqEl
      ? activeSqEl.dataset.square
      : (moves[0] ? String(moves[0].from) : null);

    const color = state.game.turn;
    promoChoicesEl.innerHTML = "";

    for (const promoType of ["Q", "R", "B", "N"]) {
      const move = moves.find((m) => m.promotion === promoType);
      if (!move) continue;
      const promoName = (Engine.PIECE_NAMES && Engine.PIECE_NAMES[promoType]) || promoType;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "promo-btn";
      btn.setAttribute("aria-label", `Promote to ${promoName}`);
      btn.innerHTML = pieceSvg(color, promoType);
      btn.addEventListener("click", () => {
        promoModal.classList.add("hidden");
        state.pendingPromotion = null;
        promoReturnFocusSq = null;
        executeMove(move);
      });
      promoChoicesEl.appendChild(btn);
    }

    promoModal.classList.remove("hidden");
    const firstBtn = promoChoicesEl.querySelector(".promo-btn");
    if (firstBtn) firstBtn.focus();
  }

  function closePromotionPicker() {
    if (!state.pendingPromotion) return;
    const returnSq = promoReturnFocusSq;
    promoReturnFocusSq = null;
    promoModal.classList.add("hidden");
    state.pendingPromotion = null;
    state.viewPly = null;
    clearSelection();
    renderBoard();
    if (returnSq !== null) {
      const sqBtn = boardEl.querySelector(`[data-square="${CSS.escape(String(returnSq))}"]`);
      if (sqBtn && typeof sqBtn.focus === "function") {
        sqBtn.focus({ preventScroll: true });
      }
    }
  }

  promoModal.addEventListener("click", (e) => {
    if (e.target === promoModal) {
      closePromotionPicker();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (promoModal.classList.contains("hidden") || !state.pendingPromotion) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closePromotionPicker();
      return;
    }
    if (e.key === "Tab") {
      const btns = Array.from(promoChoicesEl.querySelectorAll(".promo-btn"));
      if (btns.length === 0) return;
      const first = btns[0];
      const last = btns[btns.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  function selectSquare(sq) {
    const piece = state.game.board[sq];
    if (!piece || piece.color !== state.game.turn) return;
    state.selectedSquare = sq;
    state.legalMovesForSelected = Engine.getLegalMoves(state.game, sq);
    renderBoard();
  }

  function attemptMove(fromSq, toSq) {
    const matching = Engine.getLegalMoves(state.game, fromSq).filter((m) => m.to === toSq);
    if (matching.length === 0) return false;

    if (matching.length > 1 && matching[0].promotion) {
      openPromotionPicker(matching);
      return true;
    }

    executeMove(matching[0]);
    return true;
  }

  function onSquareClick(sq) {
    if (!canHumanAct()) return;

    if (state.selectedSquare !== null) {
      if (state.selectedSquare === sq) {
        clearSelection();
        renderBoard();
        return;
      }

      if (attemptMove(state.selectedSquare, sq)) {
        return;
      }
    }

    const clickedPiece = state.game.board[sq];
    if (clickedPiece && clickedPiece.color === state.game.turn) {
      selectSquare(sq);
    } else if (state.selectedSquare !== null) {
      clearSelection();
      renderBoard();
    }
  }

  const STOCKFISH_LEVELS = {
    "1": { limitStrength: false, skill: 0, elo: 1320, depth: 2, movetime: 60 },
    "2": { limitStrength: false, skill: 3, elo: 1320, depth: 4, movetime: 100 },
    "3": { limitStrength: false, skill: 7, elo: 1320, depth: 6, movetime: 150 },
    "4": { limitStrength: true, skill: 10, elo: 1550, depth: 8, movetime: 250 },
    "5": { limitStrength: true, skill: 13, elo: 1850, depth: 10, movetime: 400 },
    "6": { limitStrength: true, skill: 16, elo: 2200, depth: 12, movetime: 650 },
    "7": { limitStrength: true, skill: 18, elo: 2600, depth: 15, movetime: 950 },
    "8": { limitStrength: false, skill: 20, elo: 3190, depth: 0, movetime: 1400 },
  };

  let sfWorker = null;
  let sfReady = false;
  let sfBootFailed = false;
  let sfWaiters = [];
  let sfRunningGo = null; // { resolve, reject, cancelled, stopped, doneResolve, donePromise }
  let sfReadyWaiters = [];
  let sfNeedsNewGame = false;
  let sfDownloadProgress = null;
  let aiSearchSeq = 0;

  function resolveReadyWaiters() {
    const readyList = sfReadyWaiters.splice(0);
    readyList.forEach((fn) => fn());
  }

  function waitForStockfishReady(worker, timeoutMs = 4000) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      sfReadyWaiters.push(finish);
      try {
        worker.postMessage("isready");
      } catch {
        finish();
      }
    });
  }

  function ensureStockfish() {
    if (sfBootFailed || typeof Worker === "undefined") {
      return Promise.reject(new Error("Web Worker unavailable"));
    }
    if (sfReady && sfWorker) {
      return Promise.resolve(sfWorker);
    }
    setEngineLoading(true);
    renderStatus();
    renderControls();
    return new Promise((resolve, reject) => {
      sfWaiters.push({ resolve, reject });
      if (sfWorker) return;

      try {
        sfWorker = new Worker("engines/stockfish-19-lite-single.js");
      } catch (err) {
        sfBootFailed = true;
        setEngineLoading(false);
        sfDownloadProgress = null;
        renderControls();
        const waiters = sfWaiters.splice(0);
        waiters.forEach((w) => w.reject(err));
        return;
      }

      if (typeof MessageChannel !== "undefined") {
        try {
          const channel = new MessageChannel();
          channel.port1.onmessage = (ev) => {
            const p = ev.data;
            if (!p || typeof p.percent !== "number") return;
            sfDownloadProgress = Math.max(0, Math.min(100, Math.round(p.percent * 100)));
            if (!sfReady) {
              renderControls();
            }
            if (p.percent >= 1) {
              channel.port1.close();
            }
          };
          sfWorker.postMessage({ progressPort: channel.port2 }, [channel.port2]);
        } catch {
          // Progress port is optional.
        }
      }

      let sawUciOk = false;
      let initTimer = null;
      const clearInitTimer = () => {
        if (initTimer !== null) {
          clearTimeout(initTimer);
          initTimer = null;
        }
      };
      sfWorker.onmessage = (e) => {
        const line = typeof e.data === "string" ? e.data.trim() : "";
        if (!line) return;

        if (line === "uciok") {
          sawUciOk = true;
          clearInitTimer();
          sfWorker.postMessage("isready");
        } else if (line === "readyok") {
          clearInitTimer();
          if (!sfReady) {
            sfReady = true;
            setEngineLoading(false);
            sfDownloadProgress = null;
            renderStatus();
            renderControls();
            const waiters = sfWaiters.splice(0);
            waiters.forEach((w) => w.resolve(sfWorker));
          }
          resolveReadyWaiters();
        } else if (line.startsWith("bestmove ")) {
          const bestStr = line.split(/\s+/)[1];
          if (sfRunningGo) {
            const cur = sfRunningGo;
            sfRunningGo = null;
            if (!cur.cancelled) {
              cur.resolve(bestStr);
            }
            cur.doneResolve();
          }
        }
      };

      sfWorker.onerror = (err) => {
        clearInitTimer();
        sfBootFailed = true;
        if (sfWorker) {
          sfWorker.terminate();
          sfWorker = null;
        }
        setEngineLoading(false);
        sfDownloadProgress = null;
        renderStatus();
        renderControls();
        if (sfRunningGo) {
          const cur = sfRunningGo;
          sfRunningGo = null;
          if (!cur.cancelled) {
            cur.reject(err);
          }
          cur.doneResolve();
        }
        resolveReadyWaiters();
        const waiters = sfWaiters.splice(0);
        waiters.forEach((w) => w.reject(err));
      };

      sfWorker.postMessage("uci");
      initTimer = setTimeout(() => {
        initTimer = null;
        if (!sawUciOk && !sfReady) {
          sfBootFailed = true;
          if (sfWorker) {
            sfWorker.terminate();
            sfWorker = null;
          }
          setEngineLoading(false);
          sfDownloadProgress = null;
          renderStatus();
          renderControls();
          resolveReadyWaiters();
          const waiters = sfWaiters.splice(0);
          waiters.forEach((w) => w.reject(new Error("Stockfish init timeout")));
        }
      }, 15000);
    });
  }

  function prewarmStockfish() {
    if (
      state.replay ||
      state.mode !== "ai" ||
      sfReady ||
      sfBootFailed ||
      typeof Worker === "undefined" ||
      window.location.protocol === "file:" ||
      (navigator.connection && navigator.connection.saveData)
    ) {
      return;
    }
    ensureStockfish().catch(() => {});
  }

  function scheduleIdlePrewarm() {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(() => prewarmStockfish(), { timeout: 1500 });
    } else {
      setTimeout(prewarmStockfish, 700);
    }
  }

  async function waitForActiveGoDrain(worker, timeoutMs = 3000) {
    if (!sfRunningGo) return false;
    const cur = sfRunningGo;
    if (!cur.stopped) {
      cur.stopped = true;
      cur.cancelled = true;
      cur.reject(new Error("Superseded"));
      try {
        worker.postMessage("stop");
      } catch {
        // ignore
      }
    }
    await Promise.race([
      cur.donePromise,
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
    if (sfRunningGo === cur) {
      sfRunningGo = null;
      if (sfWorker) {
        try {
          sfWorker.terminate();
        } catch {
          // ignore
        }
        sfWorker = null;
        sfReady = false;
        sfNeedsNewGame = false;
        setEngineLoading(false);
      }
      return false;
    }
    return true;
  }

  async function queryStockfishBestMove(positionCmd, levelKey, seq) {
    const cfg = STOCKFISH_LEVELS[levelKey] || STOCKFISH_LEVELS["4"];
    let worker = await ensureStockfish();
    if (seq !== aiSearchSeq) {
      throw new Error("Superseded");
    }

    const wasInterrupted = await waitForActiveGoDrain(worker);
    if (seq !== aiSearchSeq) {
      throw new Error("Superseded");
    }

    if (!sfWorker) {
      worker = await ensureStockfish();
      if (seq !== aiSearchSeq) {
        throw new Error("Superseded");
      }
    } else if (wasInterrupted) {
      await waitForStockfishReady(worker);
      if (seq !== aiSearchSeq) {
        throw new Error("Superseded");
      }
    }

    if (sfNeedsNewGame) {
      sfNeedsNewGame = false;
      worker.postMessage("ucinewgame");
      await waitForStockfishReady(worker);
      if (seq !== aiSearchSeq) {
        throw new Error("Superseded");
      }
    }

    return new Promise((resolve, reject) => {
      let doneResolve;
      const donePromise = new Promise((res) => {
        doneResolve = res;
      });
      sfRunningGo = {
        resolve,
        reject,
        cancelled: false,
        stopped: false,
        doneResolve,
        donePromise,
      };
      worker.postMessage(`setoption name Skill Level value ${cfg.skill}`);
      worker.postMessage(`setoption name UCI_LimitStrength value ${cfg.limitStrength}`);
      if (cfg.limitStrength) {
        worker.postMessage(`setoption name UCI_Elo value ${cfg.elo}`);
      }
      worker.postMessage(positionCmd);
      const goCmd = cfg.depth > 0
        ? `go depth ${cfg.depth} movetime ${cfg.movetime}`
        : `go movetime ${cfg.movetime}`;
      worker.postMessage(goCmd);
    });
  }

  function cancelPendingAi() {
    aiSearchSeq += 1;
    clearTimeout(state.aiTimerId);
    if (sfWorker && sfRunningGo && !sfRunningGo.stopped) {
      sfRunningGo.stopped = true;
      sfRunningGo.cancelled = true;
      sfRunningGo.reject(new Error("Cancelled"));
      try {
        sfWorker.postMessage("stop");
      } catch {
        // ignore
      }
    }
  }

  let fallbackWorker = null;
  let fallbackWorkerFailed = false;
  let fallbackReqId = 0;
  const fallbackPending = new Map();

  function ensureFallbackWorker() {
    if (fallbackWorker) return fallbackWorker;
    if (fallbackWorkerFailed || typeof Worker === "undefined") return null;
    try {
      fallbackWorker = new Worker("fallback-worker.js");
      fallbackWorker.onmessage = (e) => {
        const m = e.data;
        if (!m || !fallbackPending.has(m.id)) return;
        const p = fallbackPending.get(m.id);
        fallbackPending.delete(m.id);
        if (m.type === "error") p.reject(new Error(m.message || "Fallback worker error"));
        else p.resolve(m.uci || null);
      };
      fallbackWorker.onerror = (err) => {
        fallbackWorkerFailed = true;
        if (fallbackWorker) {
          fallbackWorker.terminate();
          fallbackWorker = null;
        }
        for (const p of fallbackPending.values()) p.reject(err);
        fallbackPending.clear();
      };
      return fallbackWorker;
    } catch {
      fallbackWorkerFailed = true;
      return null;
    }
  }

  function queryFallbackBestMove(game, levelKey) {
    const worker = ensureFallbackWorker();
    if (!worker) return Promise.reject(new Error("Fallback worker unavailable"));
    return new Promise((resolve, reject) => {
      const id = ++fallbackReqId;
      fallbackPending.set(id, { resolve, reject });
      try {
        worker.postMessage({
          type: "choose_move",
          id,
          fen: Engine.gameToFen(game),
          positionCounts: Object.assign({}, game.positionCounts || {}),
          level: levelKey,
        });
      } catch (err) {
        fallbackPending.delete(id);
        reject(err);
      }
    });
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
    renderControls();
    const mySeq = aiSearchSeq;
    const positionCmd = Engine.gameToUciPosition(state.game);
    const levelKey = state.difficulty;

    state.aiTimerId = setTimeout(async () => {
      if (mySeq !== aiSearchSeq) return;
      let move = null;
      try {
        const uci = await queryStockfishBestMove(positionCmd, levelKey, mySeq);
        if (mySeq !== aiSearchSeq) return;
        move = Engine.uciToMove(state.game, uci);
      } catch {
        // Fallback to built-in JS engine worker (e.g. file:// protocol or WASM failure)
      }
      if (mySeq !== aiSearchSeq) return;
      if (!move) {
        try {
          const fallbackUci = await queryFallbackBestMove(state.game, levelKey);
          if (mySeq !== aiSearchSeq) return;
          move = Engine.uciToMove(state.game, fallbackUci);
        } catch {
          // Final main-thread fallback if Web Worker API is unavailable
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
    state.pendingPromotion = null;
    promoModal.classList.add("hidden");
    clearSelection();
    if (state.replay && state.replay.player) {
      state.replay.player.destroy();
    }

    state.flipped = entry.mode === "ai" && entry.humanSide === "b";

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
      HistoryUI.resetCopyFeedback(copyFenBtn, "FEN");
      HistoryUI.resetCopyFeedback(copyPgnBtn, "PGN");
    }
    cancelPendingAi();
    if (sfReady && sfWorker) {
      sfNeedsNewGame = true;
    }
    state.isAiThinking = false;
    state.pendingPromotion = null;
    state.viewPly = null;
    promoReturnFocusSq = null;
    promoModal.classList.add("hidden");
    clearSelection();
    state.game = Engine.createGame();
    if (matchClock) {
      matchClock.setPreset(state.timeControl);
      if (state.mode !== "ai") matchClock.setPaused(false);
    }
    state.flipped = state.mode === "ai" && state.humanColor === "b";
    state.startedAt = Date.now();
    state.recorded = false;
    state.lastRatingChange = null;
    persistActiveGame();
    renderAll();
    scheduleAiIfNeeded();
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
    if (
      saved &&
      !saved.isFinished &&
      saved.game &&
      saved.game.status === "playing" &&
      Array.isArray(saved.game.board) &&
      saved.game.board.length === 64 &&
      Array.isArray(saved.game.history) &&
      saved.game.history.length > 0
    ) {
      state.mode = saved.mode === "pvp" ? "pvp" : "ai";
      state.difficulty = normalizeDifficulty(saved.difficulty);
      state.humanColor = saved.humanColor === "b" ? "b" : "w";
      state.timeControl = Clock
        ? Clock.normalizeTimeControl(saved.timeControl || state.timeControl)
        : "off";
      state.flipped = Boolean(saved.flipped);
      state.startedAt = Number.isFinite(saved.startedAt) ? saved.startedAt : Date.now();
      state.recorded = Boolean(saved.recorded);
      state.game = saved.game;
      state.game.positionCounts = Object.assign(Object.create(null), saved.game.positionCounts || {});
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
      syncSegmentedButtons("[data-color]", "color", state.humanColor);
      syncSegmentedButtons("[data-clock]", "clock", state.timeControl);
      renderAll();
      scheduleAiIfNeeded();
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

  undoBtn.addEventListener("click", () => {
    const minUndo = state.mode === "ai" && state.humanColor === "b" ? 2 : 1;
    if (
      state.isAiThinking ||
      state.game.status !== "playing" ||
      state.game.history.length < minUndo
    ) return;
    if (resignConfirm) resignConfirm.reset();
    promoModal.classList.add("hidden");
    state.pendingPromotion = null;
    state.viewPly = null;
    clearSelection();

    if (state.mode === "ai") {
      // Undo back to the human's turn.
      Engine.undoMove(state.game);
      if (state.game.turn !== state.humanColor && state.game.history.length > 0) {
        Engine.undoMove(state.game);
      }
    } else {
      Engine.undoMove(state.game);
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
  });

  if (navFirstBtn) navFirstBtn.addEventListener("click", () => setViewPly(0));
  if (navPrevBtn) navPrevBtn.addEventListener("click", () => {
    const cur = state.viewPly !== null ? state.viewPly : state.game.history.length;
    setViewPly(cur - 1);
  });
  if (navNextBtn) navNextBtn.addEventListener("click", () => {
    const cur = state.viewPly !== null ? state.viewPly : state.game.history.length;
    setViewPly(cur + 1);
  });
  if (navLastBtn) navLastBtn.addEventListener("click", () => setViewPly(null));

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
    state.pendingPromotion = null;
    promoModal.classList.add("hidden");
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
      getSize: () => 8,
      onEscape: () => {
        if (state.selectedSquare !== null) {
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
        const p = state.game.board[sq];
        return Boolean(p && p.color === state.game.turn);
      },
      onDragStart: (sq) => {
        const p = state.game.board[sq];
        if (!p || p.color !== state.game.turn) return;
        state.selectedSquare = sq;
        state.legalMovesForSelected = Engine.getLegalMoves(state.game, sq);
        updateTargetHighlights();
      },
      onDrop: (fromSq, toSq) => {
        if (!canHumanAct() || !attemptMove(fromSq, toSq)) {
          clearSelection();
          renderBoard();
          return false;
        }
        return true;
      },
      onDragCancel: () => {
        clearSelection();
        renderBoard();
      },
    });
  }

  if (copyFenBtn && HistoryUI) {
    copyFenBtn.addEventListener("click", () => {
      HistoryUI.copyTextWithFeedback(
        copyFenBtn,
        () => {
          if (state.replay && state.replay.frame && state.replay.frame.fen) {
            return state.replay.frame.fen;
          }
          if (state.viewPly !== null && state.viewPly < state.game.history.length) {
            const clamped = Math.max(0, state.viewPly);
            const sim = Engine.createGame(state.game.startFen || Engine.START_FEN);
            for (let i = 0; i < clamped; i += 1) {
              const m = state.game.history[i].move;
              const legal = Engine.getLegalMoves(sim, m.from).find(
                (lm) => lm.to === m.to && (lm.promotion || null) === (m.promotion || null)
              );
              if (!legal) break;
              Engine.makeMove(sim, legal, true);
            }
            return Engine.gameToFen(sim);
          }
          return Engine.gameToFen(state.game);
        },
        "FEN"
      );
    });
  }

  if (copyPgnBtn && HistoryUI && Replay) {
    copyPgnBtn.addEventListener("click", () => {
      HistoryUI.copyTextWithFeedback(
        copyPgnBtn,
        () => {
          if (state.replay && state.replay.entry) {
            return Replay.formatChessPgn(state.replay.entry);
          }
          const g = state.game;
          return Replay.formatChessPgn({
            mode: state.mode,
            difficulty: state.difficulty,
            humanSide: state.humanColor,
            winnerSide: g.winner || null,
            endReason: g.status === "resigned" ? "resignation" : g.status,
            moves: g.history.map((h) => h.san),
            startedAt: state.startedAt,
            endedAt: Date.now(),
          });
        },
        "PGN"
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
})();
