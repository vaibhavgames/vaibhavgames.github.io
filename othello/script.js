(() => {
  "use strict";

  const Engine = window.OthelloEngine;
  const Storage = window.VaibhavStorage;
  const Replay = window.VaibhavReplay;
  const HistoryUI = window.VaibhavHistoryUI;
  const BoardNav = window.VaibhavBoardNav;
  const ClockMod = window.VaibhavClock;
  const Glicko2 = window.VaibhavGlicko2;

  const GAME_ID = "othello";

  const boardEl = document.getElementById("board");
  const statusEl = document.getElementById("status");
  const ruleHintEl = document.getElementById("rule-hint");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const undoBtn = document.getElementById("undo-btn");
  const resignBtn = document.getElementById("resign-btn");
  const newGameBtn = document.getElementById("new-game-btn");
  const copyLogBtn = document.getElementById("copy-log-btn");
  const statsBtn = document.getElementById("stats-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundIconEl = document.getElementById("sound-icon");
  const replayMountEl = document.getElementById("replay-mount");

  const modeBtns = Array.from(document.querySelectorAll("[data-mode]"));
  const diffBtns = Array.from(document.querySelectorAll("[data-difficulty]"));
  const colorBtns = Array.from(document.querySelectorAll("[data-color]"));
  const clockBtns = Array.from(document.querySelectorAll("[data-clock]"));
  const difficultyGroup = document.getElementById("difficulty-group");
  const colorGroup = document.getElementById("color-group");
  const engineLevelBadge = document.getElementById("engine-level-badge");
  const lockNoteEl = document.getElementById("difficulty-lock-note");
  const playerRatingChip = document.getElementById("player-rating-chip");
  const engineRatingChip = document.getElementById("engine-rating-chip");

  const topSwatch = document.getElementById("top-swatch");
  const topName = document.getElementById("top-name");
  const topRating = document.getElementById("top-rating");
  const topCount = document.getElementById("top-count");
  const topClock = document.getElementById("top-clock");
  const bottomSwatch = document.getElementById("bottom-swatch");
  const bottomName = document.getElementById("bottom-name");
  const bottomRating = document.getElementById("bottom-rating");
  const bottomCount = document.getElementById("bottom-count");
  const bottomClock = document.getElementById("bottom-clock");

  const prefs = Storage ? Storage.getPreferences(GAME_ID) : {};
  let mode = prefs.mode === "pvp" ? "pvp" : "ai";
  let difficulty = Storage ? Storage.normalizeDifficulty(prefs.difficulty, "4") : "4";
  let humanColor = prefs.humanColor === "w" ? "w" : "b";
  let timeControl = ClockMod ? ClockMod.normalizeTimeControl(prefs.timeControl || "off") : "off";
  let soundEnabled = Storage ? Storage.isSoundEnabled() : true;

  let game = Engine.createGame();
  let aiTimer = null;
  let aiThinking = false;
  let startedAt = Date.now();
  let gameRecorded = false;
  let resignedBy = null;
  let timedOutBy = null;
  let activeReplay = null;
  let replayBoardBar = null;
  let audioCtx = null;

  const matchClock = ClockMod
    ? ClockMod.createMatchClock({
        sides: ["b", "w"],
        presetId: timeControl,
        onTick: renderClocks,
        onFlag: handleTimeout,
      })
    : null;

  const resignConfirm = HistoryUI
    ? HistoryUI.createConfirmAction(resignBtn, {
        defaultLabel: "Resign",
        confirmLabel: "Confirm Resign?",
        onConfirm: handleResign,
      })
    : null;

  if (BoardNav) {
    BoardNav.attachBoardKeyboardNav(boardEl, { getSize: () => 8 });
  }

  const Sounds = window.VaibhavSounds || null;
  const Pieces = window.VaibhavPieces || null;

  function playDiscSound(flipsCount = 0) {
    if (!soundEnabled) return;
    if (Sounds) {
      Sounds.play("flip", { flips: flipsCount });
      return;
    }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(flipsCount >= 4 ? 520 : 380, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(160, audioCtx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.09);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.1);
    } catch {
      // Ignore audio errors.
    }
  }

  function syncSoundIcon() {
    soundToggleBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundToggleBtn.title = soundEnabled ? "Sound On" : "Sound Off";
    if (Sounds && typeof Sounds.svgSpeakerIcon === "function") {
      soundIconEl.innerHTML = Sounds.svgSpeakerIcon(soundEnabled);
    } else {
      soundIconEl.textContent = soundEnabled ? "Sound" : "Muted";
    }
  }

  function savePrefs() {
    if (!Storage) return;
    Storage.savePreferences(GAME_ID, { mode, difficulty, humanColor, timeControl, soundEnabled });
  }

  function isHumanTurn() {
    if (activeReplay || game.isOver) return false;
    return mode === "pvp" || game.turn === humanColor;
  }

  function persistActive() {
    if (!Storage || activeReplay) return;
    const hasProgress = game.history.length > 0 && !game.isOver;
    if (!hasProgress) {
      Storage.clearActiveGame(GAME_ID);
      return;
    }
    Storage.saveActiveGame(GAME_ID, {
      mode,
      difficulty,
      humanColor,
      timeControl,
      hasProgress: true,
      isFinished: game.isOver,
      startedAt,
      clock: matchClock ? matchClock.serialize() : null,
      game: Engine.serializeGame(game),
    });
  }

  function renderRatings() {
    if (!Storage || !Glicko2) return;
    const pr = Storage.getPlayerRating(GAME_ID);
    const er = Storage.getEngineRating(GAME_ID, difficulty);
    if (pr && playerRatingChip) {
      const delta = pr.lastDelta !== null ? ` <span class="rating-delta ${pr.lastDelta > 0 ? "up" : pr.lastDelta < 0 ? "down" : "flat"}">${Glicko2.formatDelta(pr.lastDelta)}</span>` : "";
      playerRatingChip.innerHTML = `You <strong>${Glicko2.formatRating(pr)}</strong>${delta}`;
    }
    if (er && engineRatingChip) {
      const delta = er.lastDelta !== null ? ` <span class="rating-delta ${er.lastDelta > 0 ? "up" : er.lastDelta < 0 ? "down" : "flat"}">${Glicko2.formatDelta(er.lastDelta)}</span>` : "";
      engineRatingChip.innerHTML = `Lvl ${difficulty} <strong>${Glicko2.formatRating(er)}</strong>${delta}`;
    }
  }

  function renderControls() {
    const locked = Boolean(activeReplay) || (game.history.length > 0 && !game.isOver);
    const controlsEl = document.querySelector(".controls");
    if (controlsEl) controlsEl.classList.toggle("hidden", Boolean(activeReplay));
    modeBtns.forEach((b) => {
      const active = b.dataset.mode === mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
      b.disabled = Boolean(activeReplay);
    });
    diffBtns.forEach((b) => {
      const active = b.dataset.difficulty === difficulty;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
      b.disabled = locked;
    });
    colorBtns.forEach((b) => {
      const active = b.dataset.color === humanColor;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
      b.disabled = locked;
    });
    clockBtns.forEach((b) => {
      const active = b.dataset.clock === timeControl;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
      b.disabled = locked;
    });
    difficultyGroup.classList.toggle("hidden", mode !== "ai");
    difficultyGroup.classList.toggle("is-locked", locked && mode === "ai");
    colorGroup.classList.toggle("hidden", mode !== "ai");
    lockNoteEl.classList.toggle("hidden", !locked || Boolean(activeReplay));
    engineLevelBadge.textContent = `Alpha-Beta • Lvl ${difficulty}`;
    const minUndo = mode === "ai" && humanColor === "w" ? 2 : 1;
    undoBtn.disabled = Boolean(activeReplay) || game.isOver || aiThinking || game.undoStack.length < minUndo;
    resignBtn.disabled = Boolean(activeReplay) || game.isOver || game.history.length === 0;
    renderRatings();
  }

  function renderClocks(snap) {
    if (!matchClock) return;
    const s = snap || matchClock.getSnapshot();
    const topSide = mode === "ai" ? Engine.opponent(humanColor) : "w";
    const bottomSide = mode === "ai" ? humanColor : "b";

    [
      [topClock, topSide],
      [bottomClock, bottomSide],
    ].forEach(([el, side]) => {
      if (!s.enabled) {
        el.classList.add("hidden");
        return;
      }
      el.classList.remove("hidden");
      const ms = s.remaining[side] ?? 0;
      el.textContent = ClockMod.formatClockMs(ms);
      el.classList.toggle("active", s.running && s.activeSide === side);
      el.classList.toggle("low-time", ms > 0 && ms <= 30000);
      el.classList.toggle("flagged", ms === 0 || timedOutBy === side);
    });
  }

  function renderStrips(board) {
    const counts = Engine.countDiscs(board);
    const topSide = mode === "ai" ? Engine.opponent(humanColor) : "w";
    const bottomSide = mode === "ai" ? humanColor : "b";

    topSwatch.className = `player-swatch ${topSide === "w" ? "swatch-white" : "swatch-black"}`;
    bottomSwatch.className = `player-swatch ${bottomSide === "w" ? "swatch-white" : "swatch-black"}`;

    if (mode === "ai") {
      topName.textContent = `AI (${topSide === "w" ? "White" : "Black"})`;
      bottomName.textContent = `You (${bottomSide === "w" ? "White" : "Black"})`;
      if (Storage && Glicko2) {
        const er = Storage.getEngineRating(GAME_ID, difficulty);
        const pr = Storage.getPlayerRating(GAME_ID);
        topRating.textContent = er ? Glicko2.formatRating(er) : "";
        bottomRating.textContent = pr ? Glicko2.formatRating(pr) : "";
        topRating.classList.remove("hidden");
        bottomRating.classList.remove("hidden");
      }
    } else {
      topName.textContent = "Player 2 (White)";
      bottomName.textContent = "Player 1 (Black)";
      topRating.classList.add("hidden");
      bottomRating.classList.add("hidden");
    }

    topCount.textContent = String(counts[topSide]);
    bottomCount.textContent = String(counts[bottomSide]);
  }

  function renderBoard(frame = null) {
    const focusSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;
    const board = frame ? frame.board : game.board;
    const legal = !frame && isHumanTurn() ? Engine.getLegalMoves(game) : [];
    const legalMap = new Map(legal.map((m) => [m.sq, m]));
    const lastMove = frame
      ? (frame.highlightSquares && frame.highlightSquares[0] !== undefined ? frame.highlightSquares[0] : null)
      : game.lastMove;
    const flippedSet = new Set(frame ? [] : game.lastFlips);

    const frag = document.createDocumentFragment();
    for (let r = 0; r < 8; r += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = "othello-row";
      rowEl.setAttribute("role", "row");
      for (let c = 0; c < 8; c += 1) {
        const sq = r * 8 + c;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.square = String(sq);
        btn.setAttribute("role", "gridcell");
        const piece = board[sq];
        const legalMove = legalMap.get(sq);
        btn.className = "othello-sq";
        if (legalMove) btn.classList.add("legal");
        if (sq === lastMove) btn.classList.add("last-move");
        if (flippedSet.has(sq)) btn.classList.add("flipped");

        const coord = Engine.squareToNotation(sq);
        const label = piece
          ? `${coord}, ${piece === "b" ? "Black" : "White"}`
          : legalMove
            ? `${coord}, legal move (flips ${legalMove.flips.length})`
            : `${coord}, empty`;
        btn.setAttribute("aria-label", label);

        if (piece) {
          const disc = document.createElement("span");
          disc.className = `othello-disc ${piece}`;
          const pt = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
          if (pt === "letter") disc.textContent = piece === "b" ? "B" : "W";
          else if (pt === "contrast") disc.textContent = piece === "b" ? "●" : "◆";
          if (!frame && (sq === lastMove || flippedSet.has(sq))) {
            disc.classList.add("flip-in");
          }
          btn.appendChild(disc);
        } else if (legalMove) {
          const dot = document.createElement("span");
          dot.className = "othello-dot";
          dot.setAttribute("aria-hidden", "true");
          dot.textContent = String(legalMove.flips.length);
          btn.appendChild(dot);
        }

        if (legalMove) {
          btn.addEventListener("click", () => handleHumanMove(legalMove));
        }
        rowEl.appendChild(btn);
      }
      frag.appendChild(rowEl);
    }

    boardEl.dataset.pieceTheme = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
    boardEl.innerHTML = "";
    boardEl.appendChild(frag);
    renderStrips(board);
    if (BoardNav) {
      if (focusSq !== null) BoardNav.restoreBoardFocus(boardEl, focusSq);
      else BoardNav.syncRovingTabindex(boardEl);
    }
  }

  function renderHistory() {
    const moves = game.history;
    moveListEl.innerHTML = "";
    for (let i = 0; i < moves.length; i += 2) {
      const li = document.createElement("li");
      li.className = "move-row";
      const num = document.createElement("span");
      num.className = "move-num";
      num.textContent = `${Math.floor(i / 2) + 1}.`;
      const m1 = document.createElement("span");
      m1.textContent = moves[i] || "";
      const m2 = document.createElement("span");
      m2.textContent = moves[i + 1] || "";
      li.append(num, m1, m2);
      moveListEl.appendChild(li);
    }
    const realMoves = moves.filter((m) => m !== "pass").length;
    moveCountEl.textContent = `${realMoves} ${realMoves === 1 ? "move" : "moves"}`;
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function buildResultLabel() {
    const counts = Engine.countDiscs(game.board);
    const score = `${counts.b}–${counts.w}`;
    if (resignedBy) {
      const winner = Engine.opponent(resignedBy);
      const label = mode === "ai"
        ? (winner === humanColor ? "You win" : "AI wins")
        : (winner === "b" ? "Black wins" : "White wins");
      return `${resignedBy === "b" ? "Black" : "White"} resigned — ${label}`;
    }
    if (timedOutBy) {
      const winner = Engine.opponent(timedOutBy);
      const label = mode === "ai"
        ? (winner === humanColor ? "You win" : "AI wins")
        : (winner === "b" ? "Black wins" : "White wins");
      return `Time out — ${label}`;
    }
    if (!game.winner) return `Draw (${score})`;
    if (mode === "ai") {
      return `${game.winner === humanColor ? "You win" : "AI wins"} (${score})`;
    }
    return `${game.winner === "b" ? "Black" : "White"} wins (${score})`;
  }

  function updateStatus() {
    if (activeReplay) {
      statusEl.textContent = "Viewing saved game replay";
      return;
    }
    if (game.isOver) {
      statusEl.textContent = buildResultLabel();
      return;
    }
    const sideLabel = game.turn === "b" ? "Black" : "White";
    if (aiThinking) {
      statusEl.textContent = `AI (${sideLabel}) is thinking…`;
    } else if (mode === "ai") {
      statusEl.textContent = game.turn === humanColor ? `Your turn (${sideLabel})` : `AI (${sideLabel}) to move`;
    } else {
      statusEl.textContent = `${sideLabel} to move`;
    }
  }

  function recordIfFinished() {
    if (!Storage || gameRecorded || !game.isOver) return;
    gameRecorded = true;
    if (matchClock) matchClock.stop();

    const winner = game.winner;
    let outcomeForUser = "draw";
    if (mode === "ai") {
      if (winner === humanColor) outcomeForUser = "win";
      else if (winner && winner !== humanColor) outcomeForUser = "loss";
    } else {
      if (winner === "b") outcomeForUser = "p1_win";
      else if (winner === "w") outcomeForUser = "p2_win";
    }

    Storage.recordCompletedGame(GAME_ID, {
      mode,
      difficulty,
      humanSide: mode === "ai" ? humanColor : null,
      winnerSide: winner,
      outcomeForUser,
      endReason: game.endReason || "completed",
      resultLabel: buildResultLabel(),
      moveCount: game.history.filter((m) => m !== "pass").length,
      moves: game.history.slice(),
      finalBoard: game.board.slice(),
      startedAt,
      endedAt: Date.now(),
    });
    Storage.clearActiveGame(GAME_ID);
    renderRatings();
  }

  function showHint(text) {
    if (!text) {
      ruleHintEl.classList.add("hidden");
      ruleHintEl.textContent = "";
      return;
    }
    ruleHintEl.textContent = text;
    ruleHintEl.classList.remove("hidden");
  }

  function handleAutoPassIfNeeded() {
    if (game.isOver) return false;
    if (Engine.getLegalMoves(game).length > 0) return false;
    const passerSide = game.turn;
    const passer = passerSide === "b" ? "Black" : "White";
    Engine.passTurn(game, true);
    showHint(`${passer} has no legal moves — forced pass.`);
    if (game.isOver) {
      if (matchClock) matchClock.stop();
      recordIfFinished();
    } else if (matchClock) {
      // Forced pass must not award a free increment to the passed player.
      matchClock.resumeTurn(game.turn);
    }
    return true;
  }

  function handleHumanMove(move) {
    if (!isHumanTurn() || aiThinking) return;
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) return;
    if (resignConfirm) resignConfirm.reset();
    showHint("");
    const rec = Engine.makeMove(game, move, true);
    if (!rec) return;

    playDiscSound(rec.flips.length);
    if (game.isOver) {
      if (matchClock) matchClock.stop();
      recordIfFinished();
    } else {
      if (matchClock && !matchClock.onMoveComplete(rec.mover, game.turn, true)) return;
      handleAutoPassIfNeeded();
      if (!game.isOver) persistActive();
    }

    renderAll();
    maybeScheduleAi();
  }

  function maybeScheduleAi() {
    clearTimeout(aiTimer);
    if (activeReplay || game.isOver || mode !== "ai" || game.turn === humanColor) {
      aiThinking = false;
      updateStatus();
      return;
    }
    aiThinking = true;
    updateStatus();
    renderControls();
    const delay = difficulty === "8" ? 160 : 260;
    aiTimer = setTimeout(() => {
      aiThinking = false;
      if (activeReplay || game.isOver || mode !== "ai" || game.turn === humanColor) return;
      const move = Engine.chooseAiMove(game, difficulty);
      if (!move) {
        handleAutoPassIfNeeded();
      } else {
        const rec = Engine.makeMove(game, move, true);
        if (rec) {
          playDiscSound(rec.flips.length);
          if (game.isOver) {
            if (matchClock) matchClock.stop();
          } else if (matchClock && !matchClock.onMoveComplete(rec.mover, game.turn, true)) {
            return;
          }
        }
        if (!game.isOver && handleAutoPassIfNeeded() && !game.isOver && game.turn !== humanColor) {
          renderAll();
          maybeScheduleAi();
          return;
        }
      }
      if (game.isOver) recordIfFinished();
      else persistActive();
      renderAll();
      if (!game.isOver && mode === "ai" && game.turn !== humanColor) {
        maybeScheduleAi();
      }
    }, delay);
  }

  function handleResign() {
    if (activeReplay || game.isOver) return;
    clearTimeout(aiTimer);
    aiThinking = false;
    resignedBy = mode === "ai" ? humanColor : game.turn;
    game.isOver = true;
    game.winner = Engine.opponent(resignedBy);
    game.endReason = "resignation";
    if (soundEnabled && Sounds) Sounds.play("resign");
    recordIfFinished();
    renderAll();
  }

  function handleTimeout(flaggedSide) {
    if (activeReplay || game.isOver) return;
    clearTimeout(aiTimer);
    aiThinking = false;
    timedOutBy = flaggedSide;
    game.isOver = true;
    game.winner = Engine.opponent(flaggedSide);
    game.endReason = "timeout";
    recordIfFinished();
    renderAll();
  }

  function startNewGame() {
    exitReplay();
    clearTimeout(aiTimer);
    aiThinking = false;
    if (resignConfirm) resignConfirm.reset();
    showHint("");
    game = Engine.createGame();
    startedAt = Date.now();
    gameRecorded = false;
    resignedBy = null;
    timedOutBy = null;
    if (matchClock) matchClock.setPreset(timeControl);
    if (Storage) Storage.clearActiveGame(GAME_ID);
    renderAll();
    maybeScheduleAi();
  }

  function handleUndo() {
    const minUndo = mode === "ai" && humanColor === "w" ? 2 : 1;
    if (activeReplay || aiThinking || game.isOver || game.undoStack.length < minUndo) return;
    if (resignConfirm) resignConfirm.reset();
    showHint("");
    if (mode === "ai") {
      Engine.undoMove(game);
      while (
        game.undoStack.length > 0 &&
        (game.turn !== humanColor || Engine.getLegalMoves(game).length === 0)
      ) {
        Engine.undoMove(game);
      }
    } else {
      Engine.undoMove(game);
      while (game.undoStack.length > 0 && Engine.getLegalMoves(game).length === 0) {
        Engine.undoMove(game);
      }
    }
    if (matchClock && matchClock.isEnabled()) {
      if (game.history.length === 0) matchClock.setPreset(timeControl);
      else matchClock.resumeTurn(game.turn);
    }
    gameRecorded = false;
    resignedBy = null;
    timedOutBy = null;
    persistActive();
    renderAll();
    maybeScheduleAi();
  }

  function exitReplay() {
    if (activeReplay) {
      activeReplay.destroy();
      activeReplay = null;
    }
    replayBoardBar = null;
    replayMountEl.classList.add("hidden");
    replayMountEl.innerHTML = "";
  }

  function startBoardReplay(entry) {
    if (!Replay) return;
    const timeline = Replay.buildReplayTimeline(entry);
    if (!timeline.ok || timeline.frames.length < 2) return;
    clearTimeout(aiTimer);
    aiThinking = false;
    if (resignConfirm) resignConfirm.reset();
    showHint("");
    exitReplay();
    activeReplay = Replay.createReplayPlayer({
      timeline,
      initialIndex: 0,
      onFrame: (frame) => renderBoard(frame),
      onStateChange: (st) => {
        if (replayBoardBar) replayBoardBar.sync(st);
      },
    });
    replayBoardBar = Replay.mountBoardReplayBar(replayMountEl, entry, activeReplay, () => {
      exitReplay();
      renderAll();
    });
    activeReplay.emitCurrent();
    renderControls();
    updateStatus();
  }

  function renderAll() {
    renderBoard();
    renderHistory();
    renderControls();
    renderClocks();
    updateStatus();
  }

  modeBtns.forEach((b) => b.addEventListener("click", () => {
    const next = b.dataset.mode === "pvp" ? "pvp" : "ai";
    if (next === mode) return;
    mode = next;
    savePrefs();
    startNewGame();
  }));

  diffBtns.forEach((b) => b.addEventListener("click", () => {
    if (b.disabled) return;
    difficulty = b.dataset.difficulty;
    savePrefs();
    renderControls();
  }));

  colorBtns.forEach((b) => b.addEventListener("click", () => {
    if (b.disabled) return;
    humanColor = b.dataset.color === "w" ? "w" : "b";
    savePrefs();
    startNewGame();
  }));

  clockBtns.forEach((b) => b.addEventListener("click", () => {
    if (b.disabled) return;
    timeControl = ClockMod.normalizeTimeControl(b.dataset.clock);
    savePrefs();
    if (matchClock) matchClock.setPreset(timeControl);
    renderControls();
    renderClocks();
  }));

  undoBtn.addEventListener("click", handleUndo);
  newGameBtn.addEventListener("click", startNewGame);

  soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    if (Storage) Storage.setSoundEnabled(soundEnabled);
    syncSoundIcon();
  });

  if (HistoryUI) {
    HistoryUI.bindSoundSync((val) => {
      soundEnabled = val;
      syncSoundIcon();
    });
  }

  copyLogBtn.addEventListener("click", () => {
    if (!HistoryUI || !Replay) return;
    const entry = {
      game: GAME_ID,
      mode,
      difficulty,
      humanSide: mode === "ai" ? humanColor : null,
      winnerSide: game.winner,
      endReason: game.isOver ? (game.endReason || "completed") : "playing",
      moves: game.history.slice(),
      endedAt: Date.now(),
    };
    HistoryUI.copyTextWithFeedback(copyLogBtn, () => Replay.formatOthelloTranscript(entry), "Log");
  });

  statsBtn.addEventListener("click", () => {
    if (!HistoryUI) return;
    HistoryUI.openGameModal(GAME_ID, {
      initialTab: "stats",
      onUpdate: renderRatings,
      onReplayOnBoard: startBoardReplay,
    });
  });

  // Restore active game if present
  syncSoundIcon();
  const params = new URLSearchParams(window.location.search);
  const replayId = params.get("replay");
  let restoredReplay = false;
  if (replayId && Storage) {
    const entry = Storage.getHistory(GAME_ID).find((e) => e.id === replayId);
    if (entry) {
      startBoardReplay(entry);
      restoredReplay = Boolean(activeReplay);
      if (restoredReplay && window.history && window.history.replaceState) {
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }
  if (!restoredReplay && Storage) {
    const active = Storage.getActiveGame(GAME_ID);
    if (active && active.hasProgress && !active.isFinished && active.game) {
      mode = active.mode === "pvp" ? "pvp" : "ai";
      difficulty = Storage.normalizeDifficulty(active.difficulty, difficulty);
      humanColor = active.humanColor === "w" ? "w" : "b";
      timeControl = ClockMod ? ClockMod.normalizeTimeControl(active.timeControl || "off") : "off";
      startedAt = Number.isFinite(active.startedAt) ? active.startedAt : Date.now();
      game = Engine.restoreGame(active.game);
      if (matchClock && active.clock) matchClock.restore(active.clock);
    }
  }

  if (!activeReplay) {
    renderAll();
    if (matchClock && matchClock.isEnabled() && game.history.length > 0 && !game.isOver) {
      matchClock.resumeTurn(game.turn);
    }
    maybeScheduleAi();
  }

  document.addEventListener("vaibhav:piece-theme-change", (e) => {
    if (!e.detail || e.detail.gameId === GAME_ID) {
      if (activeReplay) activeReplay.emitCurrent();
      else renderBoard();
    }
  });
})();
