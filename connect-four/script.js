(() => {
  "use strict";

  const Engine = window.ConnectFourEngine;
  const Storage = window.VaibhavStorage;
  const Replay = window.VaibhavReplay;
  const HistoryUI = window.VaibhavHistoryUI;
  const BoardNav = window.VaibhavBoardNav;
  const ClockMod = window.VaibhavClock;
  const Glicko2 = window.VaibhavGlicko2;

  const GAME_ID = "connect-four";

  const colHeadersEl = document.getElementById("col-headers");
  const boardEl = document.getElementById("board");
  if (BoardNav) {
    BoardNav.attachBoardKeyboardNav(boardEl, {
      getCols: () => Engine.COLS,
      getRows: () => Engine.ROWS,
    });
  }
  const statusEl = document.getElementById("status");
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
  const topClock = document.getElementById("top-clock");
  const bottomSwatch = document.getElementById("bottom-swatch");
  const bottomName = document.getElementById("bottom-name");
  const bottomRating = document.getElementById("bottom-rating");
  const bottomClock = document.getElementById("bottom-clock");

  const prefs = Storage ? Storage.getPreferences(GAME_ID) : {};
  let mode = prefs.mode === "pvp" ? "pvp" : "ai";
  let difficulty = Storage ? Storage.normalizeDifficulty(prefs.difficulty, "4") : "4";
  let humanColor = prefs.humanColor === "y" ? "y" : "r";
  let timeControl = ClockMod ? ClockMod.normalizeTimeControl(prefs.timeControl || "off") : "off";
  let soundEnabled = Storage ? Storage.isSoundEnabled() : true;

  let game = Engine.createGame();
  let hoverCol = null;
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
        sides: ["r", "y"],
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

  const Sounds = window.VaibhavSounds || null;
  const Pieces = window.VaibhavPieces || null;

  function playDropSound(isWin = false) {
    if (!soundEnabled) return;
    if (Sounds) {
      Sounds.play(isWin ? "win" : "drop");
      return;
    }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = isWin ? "sine" : "triangle";
      osc.frequency.setValueAtTime(isWin ? 540 : 280, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(isWin ? 760 : 120, audioCtx.currentTime + 0.11);
      gain.gain.setValueAtTime(0.09, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.13);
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
    if (activeReplay || game.isOver || aiThinking) return false;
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
    engineLevelBadge.textContent = `Solver • Lvl ${difficulty}`;
    const minUndo = mode === "ai" && humanColor === "y" ? 2 : 1;
    undoBtn.disabled = Boolean(activeReplay) || game.isOver || aiThinking || game.undoStack.length < minUndo;
    resignBtn.disabled = Boolean(activeReplay) || game.isOver || game.history.length === 0;
    renderRatings();
  }

  function renderClocks(snap) {
    if (!matchClock) return;
    const s = snap || matchClock.getSnapshot();
    const topSide = mode === "ai" ? Engine.opponent(humanColor) : "y";
    const bottomSide = mode === "ai" ? humanColor : "r";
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

  function renderStrips() {
    const topSide = mode === "ai" ? Engine.opponent(humanColor) : "y";
    const bottomSide = mode === "ai" ? humanColor : "r";
    topSwatch.className = `c4-swatch ${topSide === "r" ? "red" : "yellow"}`;
    bottomSwatch.className = `c4-swatch ${bottomSide === "r" ? "red" : "yellow"}`;

    if (mode === "ai") {
      topName.textContent = `AI (${topSide === "r" ? "Red" : "Yellow"})`;
      bottomName.textContent = `You (${bottomSide === "r" ? "Red" : "Yellow"})`;
      if (Storage && Glicko2) {
        const er = Storage.getEngineRating(GAME_ID, difficulty);
        const pr = Storage.getPlayerRating(GAME_ID);
        topRating.textContent = er ? Glicko2.formatRating(er) : "";
        bottomRating.textContent = pr ? Glicko2.formatRating(pr) : "";
        topRating.classList.remove("hidden");
        bottomRating.classList.remove("hidden");
      }
    } else {
      topName.textContent = "Player 2 (Yellow)";
      bottomName.textContent = "Player 1 (Red)";
      topRating.classList.add("hidden");
      bottomRating.classList.add("hidden");
    }
  }

  function renderColHeaders(turnOverride) {
    const canDrop = isHumanTurn();
    const displayTurn = turnOverride || game.turn;
    const frag = document.createDocumentFragment();
    for (let c = 0; c < Engine.COLS; c += 1) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.col = String(c);
      btn.className = `c4-drop-btn turn-${displayTurn}`;
      btn.textContent = String(c + 1);
      btn.disabled = !canDrop || game.heights[c] >= Engine.ROWS;
      btn.setAttribute("aria-label", `Drop disc in column ${c + 1}`);
      btn.addEventListener("mouseenter", () => {
        hoverCol = c;
        highlightHoverCol();
      });
      btn.addEventListener("mouseleave", () => {
        hoverCol = null;
        highlightHoverCol();
      });
      btn.addEventListener("click", () => handleHumanDrop(c));
      frag.appendChild(btn);
    }
    colHeadersEl.innerHTML = "";
    colHeadersEl.appendChild(frag);
  }

  function highlightHoverCol() {
    const canDrop = isHumanTurn();
    boardEl.querySelectorAll(".c4-slot").forEach((el) => {
      const col = Number(el.dataset.col);
      el.classList.toggle("col-hover", canDrop && hoverCol === col && game.heights[col] < Engine.ROWS);
    });
  }

  function renderBoard(frame = null) {
    const focusSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;
    const board = frame ? frame.board : game.board;
    const winSet = new Set(frame ? (frame.winLine || []) : game.winLine);
    const lastMove = frame
      ? (frame.highlightSquares && frame.highlightSquares.length === 1 ? frame.highlightSquares[0] : null)
      : game.lastMove;
    const canDrop = !frame && isHumanTurn();

    const frag = document.createDocumentFragment();
    for (let row = 0; row < Engine.ROWS; row += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = "c4-row";
      rowEl.setAttribute("role", "row");
      for (let col = 0; col < Engine.COLS; col += 1) {
        const sq = row * Engine.COLS + col;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "c4-slot";
        cell.dataset.col = String(col);
        cell.dataset.square = String(sq);
        cell.setAttribute("role", "gridcell");

        const val = board[sq];
        const colPlayable = canDrop && game.heights[col] < Engine.ROWS;
        if (colPlayable) cell.classList.add("clickable");
        if (!frame && !colPlayable) cell.setAttribute("aria-disabled", "true");
        if (sq === lastMove) cell.classList.add("last-move");
        if (winSet.has(sq)) cell.classList.add("win-cell");

        const colorName = val === "r" ? "Red" : val === "y" ? "Yellow" : "empty";
        cell.setAttribute("aria-label", `Column ${col + 1}, Row ${row + 1}, ${colorName}`);

        if (val) {
          const disc = document.createElement("span");
          disc.className = `c4-disc ${val}`;
          const pt = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
          if (pt === "letter") disc.textContent = val === "r" ? "R" : "Y";
          else if (pt === "pattern") disc.textContent = val === "r" ? "★" : "◆";
          if (!frame && sq === lastMove) disc.classList.add("drop-in");
          cell.appendChild(disc);
        }

        if (!frame) {
          cell.addEventListener("mouseenter", () => {
            hoverCol = col;
            highlightHoverCol();
          });
          cell.addEventListener("mouseleave", () => {
            hoverCol = null;
            highlightHoverCol();
          });
          cell.addEventListener("click", () => handleHumanDrop(col));
        }
        rowEl.appendChild(cell);
      }
      frag.appendChild(rowEl);
    }

    boardEl.dataset.pieceTheme = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
    boardEl.innerHTML = "";
    boardEl.appendChild(frag);
    renderColHeaders(frame && frame.turn);
    renderStrips();
    highlightHoverCol();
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
      m1.textContent = moves[i] ? `Col ${moves[i]}` : "";
      const m2 = document.createElement("span");
      m2.textContent = moves[i + 1] ? `Col ${moves[i + 1]}` : "";
      li.append(num, m1, m2);
      moveListEl.appendChild(li);
    }
    moveCountEl.textContent = `${moves.length} ${moves.length === 1 ? "move" : "moves"}`;
    moveListEl.scrollTop = moveListEl.scrollHeight;
  }

  function buildResultLabel() {
    if (resignedBy) {
      const winner = Engine.opponent(resignedBy);
      const label = mode === "ai"
        ? (winner === humanColor ? "You win" : "AI wins")
        : (winner === "r" ? "Red wins" : "Yellow wins");
      return `${resignedBy === "r" ? "Red" : "Yellow"} resigned — ${label}`;
    }
    if (timedOutBy) {
      const winner = Engine.opponent(timedOutBy);
      const label = mode === "ai"
        ? (winner === humanColor ? "You win" : "AI wins")
        : (winner === "r" ? "Red wins" : "Yellow wins");
      return `Time out — ${label}`;
    }
    if (!game.winner) return "Draw — Board full";
    if (mode === "ai") {
      return `Connect Four — ${game.winner === humanColor ? "You win" : "AI wins"}`;
    }
    return `Connect Four — ${game.winner === "r" ? "Red wins" : "Yellow wins"}`;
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
    const sideLabel = game.turn === "r" ? "Red" : "Yellow";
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
      if (winner === "r") outcomeForUser = "p1_win";
      else if (winner === "y") outcomeForUser = "p2_win";
    }

    Storage.recordCompletedGame(GAME_ID, {
      mode,
      difficulty,
      humanSide: mode === "ai" ? humanColor : null,
      winnerSide: winner,
      outcomeForUser,
      endReason: game.endReason || "connect4",
      resultLabel: buildResultLabel(),
      moveCount: game.history.length,
      moves: game.history.slice(),
      finalBoard: game.board.slice(),
      startedAt,
      endedAt: Date.now(),
    });
    Storage.clearActiveGame(GAME_ID);
    renderRatings();
  }

  function handleHumanDrop(col) {
    if (!isHumanTurn()) return;
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) return;
    if (resignConfirm) resignConfirm.reset();
    const rec = Engine.makeMove(game, col, true);
    if (!rec) return;

    playDropSound(Boolean(game.winner));
    if (game.isOver) {
      if (matchClock) matchClock.stop();
      recordIfFinished();
    } else {
      if (matchClock && !matchClock.onMoveComplete(rec.mover, game.turn, true)) return;
      persistActive();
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
    renderColHeaders();
    aiTimer = setTimeout(() => {
      aiThinking = false;
      if (activeReplay || game.isOver || mode !== "ai" || game.turn === humanColor) return;
      const col = Engine.chooseAiMove(game, difficulty);
      if (col !== null) {
        const rec = Engine.makeMove(game, col, true);
        if (rec) {
          playDropSound(Boolean(game.winner));
          if (game.isOver) {
            if (matchClock) matchClock.stop();
          } else if (matchClock && !matchClock.onMoveComplete(rec.mover, game.turn, true)) {
            return;
          }
        }
      }
      if (game.isOver) recordIfFinished();
      else persistActive();
      renderAll();
    }, 180);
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
    const minUndo = mode === "ai" && humanColor === "y" ? 2 : 1;
    if (activeReplay || aiThinking || game.isOver || game.undoStack.length < minUndo) return;
    if (resignConfirm) resignConfirm.reset();
    if (mode === "ai") {
      Engine.undoMove(game);
      if (game.undoStack.length > 0 && game.turn !== humanColor) {
        Engine.undoMove(game);
      }
    } else {
      Engine.undoMove(game);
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

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT" || e.target.isContentEditable)) return;
    const modal = document.getElementById("vh-stats-modal-backdrop");
    if (modal && !modal.classList.contains("hidden")) return;
    if (/^[1-7]$/.test(e.key) && isHumanTurn()) {
      handleHumanDrop(Number(e.key) - 1);
    }
  });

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
    humanColor = b.dataset.color === "y" ? "y" : "r";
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
      endReason: game.isOver ? (game.endReason || "connect4") : "playing",
      moves: game.history.slice(),
      endedAt: Date.now(),
    };
    HistoryUI.copyTextWithFeedback(copyLogBtn, () => Replay.formatConnectFourNotation(entry), "Log");
  });

  statsBtn.addEventListener("click", () => {
    if (!HistoryUI) return;
    HistoryUI.openGameModal(GAME_ID, {
      initialTab: "stats",
      onUpdate: renderRatings,
      onReplayOnBoard: startBoardReplay,
    });
  });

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
      humanColor = active.humanColor === "y" ? "y" : "r";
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
