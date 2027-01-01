(() => {
  "use strict";

  const Engine = window.GoEngine;
  const Storage = window.VaibhavStorage;
  const Replay = window.VaibhavReplay;
  const HistoryUI = window.VaibhavHistoryUI;
  const BoardNav = window.VaibhavBoardNav;
  const ClockMod = window.VaibhavClock;
  const Glicko2 = window.VaibhavGlicko2;

  const GAME_ID = "go";

  const boardEl = document.getElementById("board");
  const statusEl = document.getElementById("status");
  const ruleHintEl = document.getElementById("rule-hint");
  const scoringPanelEl = document.getElementById("scoring-panel");
  const scoreReadoutEl = document.getElementById("score-readout");
  const confirmScoreBtn = document.getElementById("confirm-score-btn");
  const resumePlayBtn = document.getElementById("resume-play-btn");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const passBtn = document.getElementById("pass-btn");
  const undoBtn = document.getElementById("undo-btn");
  const resignBtn = document.getElementById("resign-btn");
  const newGameBtn = document.getElementById("new-game-btn");
  const copySgfBtn = document.getElementById("copy-sgf-btn");
  const statsBtn = document.getElementById("stats-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundIconEl = document.getElementById("sound-icon");
  const replayMountEl = document.getElementById("replay-mount");

  const sizeBtns = Array.from(document.querySelectorAll("[data-size]"));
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
  const topCaps = document.getElementById("top-caps");
  const topClock = document.getElementById("top-clock");
  const bottomSwatch = document.getElementById("bottom-swatch");
  const bottomName = document.getElementById("bottom-name");
  const bottomRating = document.getElementById("bottom-rating");
  const bottomCaps = document.getElementById("bottom-caps");
  const bottomClock = document.getElementById("bottom-clock");

  const prefs = Storage ? Storage.getPreferences(GAME_ID) : {};
  let boardSize = prefs.variant === "13x13" ? 13 : 9;
  let mode = prefs.mode === "pvp" ? "pvp" : "ai";
  let difficulty = Storage ? Storage.normalizeDifficulty(prefs.difficulty, "4") : "4";
  let humanColor = prefs.humanColor === "w" ? "w" : "b";
  let timeControl = ClockMod ? ClockMod.normalizeTimeControl(prefs.timeControl || "off") : "off";
  let soundEnabled = Storage ? Storage.isSoundEnabled() : true;

  let game = Engine.createGame(boardSize);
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
    BoardNav.attachBoardKeyboardNav(boardEl, { getSize: () => game.size });
  }

  const Sounds = window.VaibhavSounds || null;
  const Pieces = window.VaibhavPieces || null;

  function playStoneSound(captures = 0, kind = null) {
    if (!soundEnabled) return;
    if (Sounds) {
      if (kind) Sounds.play(kind);
      else Sounds.play(captures > 0 ? "capture" : "move");
      return;
    }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(captures > 0 ? 740 : 620, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, audioCtx.currentTime + 0.055);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.06);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.07);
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

  function variantId() {
    return `${boardSize}x${boardSize}`;
  }

  function savePrefs() {
    if (!Storage) return;
    Storage.savePreferences(GAME_ID, {
      variant: variantId(),
      mode,
      difficulty,
      humanColor,
      timeControl,
      soundEnabled,
    });
  }

  function isHumanTurn() {
    if (activeReplay || game.isOver || game.phase !== "playing" || aiThinking) return false;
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
      variant: variantId(),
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
    sizeBtns.forEach((b) => {
      const active = Number(b.dataset.size) === boardSize;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
      b.disabled = locked;
    });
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
    engineLevelBadge.textContent = `MCTS • Lvl ${difficulty}`;
    passBtn.disabled = !isHumanTurn();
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

  function renderStrips(caps) {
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

    topCaps.textContent = `${caps[topSide] || 0} cap`;
    bottomCaps.textContent = `${caps[bottomSide] || 0} cap`;
  }

  function renderScoringPanel() {
    if (activeReplay || game.phase !== "scoring" || !game.score) {
      scoringPanelEl.classList.add("hidden");
      return;
    }
    const sc = game.score;
    const diff = Math.abs(sc.diff).toFixed(1);
    const lead = sc.winner === "b" ? `Black leads +${diff}` : sc.winner === "w" ? `White leads +${diff}` : "Even";
    scoreReadoutEl.textContent = `B ${sc.bTotal.toFixed(1)} vs W ${sc.wTotal.toFixed(1)} (komi ${sc.komi}) — ${lead}`;
    scoringPanelEl.classList.remove("hidden");
  }

  function renderBoard(frame = null) {
    const focusSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;
    const size = frame && frame.board ? frame.board.size : game.size;
    const board = frame && frame.board ? frame.board.cells : game.board;
    const caps = frame && frame.captured ? frame.captured : game.captures;
    const lastMove = frame
      ? (frame.highlightSquares && frame.highlightSquares[0] !== undefined ? frame.highlightSquares[0] : null)
      : game.lastMove;
    const deadSet = new Set(frame ? [] : game.deadStones);
    const terrArr = !frame && (game.phase === "scoring" || game.phase === "finished") && game.score
      ? game.score.territory
      : null;

    boardEl.className = `go-board size-${size}`;
    const hoshiSet = new Set((Engine.HOSHI[size] || []).map(([r, c]) => r * size + c));
    const canPlay = !frame && isHumanTurn();
    const isScoring = !frame && game.phase === "scoring";

    const frag = document.createDocumentFragment();
    for (let row = 0; row < size; row += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = "go-row";
      rowEl.setAttribute("role", "row");
      for (let col = 0; col < size; col += 1) {
        const sq = row * size + col;
        const stone = board[sq];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.square = String(sq);
        btn.setAttribute("role", "gridcell");

        const classes = ["go-pt"];
        if (row === 0) classes.push("edge-top");
        if (row === size - 1) classes.push("edge-bottom");
        if (col === 0) classes.push("edge-left");
        if (col === size - 1) classes.push("edge-right");
        if (stone) classes.push(`has-${stone}`);
        if ((canPlay && !stone) || (isScoring && stone)) classes.push("clickable");
        btn.className = classes.join(" ");

        const coord = Engine.sqToCoord(sq, size);
        btn.setAttribute("aria-label", `${coord}, ${stone === "b" ? "Black stone" : stone === "w" ? "White stone" : "empty"}`);

        if (!stone && hoshiSet.has(sq)) {
          const dot = document.createElement("span");
          dot.className = "go-hoshi";
          btn.appendChild(dot);
        }

        if (stone) {
          const stEl = document.createElement("span");
          stEl.className = `go-stone ${stone}${deadSet.has(sq) ? " dead" : ""}`;
          const pt = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
          if (pt === "letter") stEl.textContent = stone === "b" ? "B" : "W";
          btn.appendChild(stEl);
          if (sq === lastMove) {
            const lm = document.createElement("span");
            lm.className = "go-last-dot";
            btn.appendChild(lm);
          }
        } else {
          if (terrArr && terrArr[sq]) {
            const tm = document.createElement("span");
            tm.className = `go-terr-mark ${terrArr[sq]}`;
            btn.appendChild(tm);
          } else if (canPlay) {
            const ghost = document.createElement("span");
            ghost.className = `go-ghost ${game.turn}`;
            btn.appendChild(ghost);
          }
        }

        if (!frame) {
          btn.addEventListener("click", () => handlePointClick(sq));
        }
        rowEl.appendChild(btn);
      }
      frag.appendChild(rowEl);
    }

    const coordsTopEl = document.getElementById("go-coords-top");
    const coordsLeftEl = document.getElementById("go-coords-left");
    if (coordsTopEl) {
      coordsTopEl.className = `go-coords-top size-${size}`;
      coordsTopEl.innerHTML = "";
      for (let col = 0; col < size; col += 1) {
        const span = document.createElement("span");
        span.textContent = Engine.COLS[col];
        coordsTopEl.appendChild(span);
      }
    }
    if (coordsLeftEl) {
      coordsLeftEl.className = `go-coords-left size-${size}`;
      coordsLeftEl.innerHTML = "";
      for (let row = 0; row < size; row += 1) {
        const span = document.createElement("span");
        span.textContent = String(size - row);
        coordsLeftEl.appendChild(span);
      }
    }

    boardEl.dataset.pieceTheme = Pieces ? Pieces.getPieceTheme(GAME_ID) : "classic";
    boardEl.innerHTML = "";
    boardEl.appendChild(frag);
    renderStrips(caps);
    renderScoringPanel();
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
    moveCountEl.textContent = `${moves.length} ${moves.length === 1 ? "move" : "moves"}`;
    moveListEl.scrollTop = moveListEl.scrollHeight;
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

  function buildResultLabel() {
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
    if (game.score) {
      const diff = Math.abs(game.score.diff).toFixed(1);
      if (!game.winner) return "Draw";
      if (mode === "ai") {
        return `${game.winner === humanColor ? "You win" : "AI wins"} by ${diff}`;
      }
      return `${game.winner === "b" ? "Black" : "White"} wins by ${diff}`;
    }
    return "Game finished";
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
    if (game.phase === "scoring") {
      statusEl.textContent = "Scoring — click dead groups to toggle, then confirm";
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
      variant: variantId(),
      mode,
      difficulty,
      humanSide: mode === "ai" ? humanColor : null,
      winnerSide: winner,
      outcomeForUser,
      endReason: game.endReason || "score",
      resultLabel: buildResultLabel(),
      moveCount: game.history.length,
      moves: game.history.slice(),
      finalBoard: { size: game.size, cells: game.board.slice() },
      startedAt,
      endedAt: Date.now(),
    });
    Storage.clearActiveGame(GAME_ID);
    renderRatings();
  }

  function handlePointClick(sq) {
    if (activeReplay || game.isOver) return;
    if (game.phase === "scoring") {
      if (Engine.toggleDeadGroup(game, sq)) {
        persistActive();
        renderBoard();
      }
      return;
    }
    if (!isHumanTurn()) return;
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) return;
    if (resignConfirm) resignConfirm.reset();

    if (game.board[sq] !== null) return;
    const rec = Engine.makeMove(game, sq, true);
    if (!rec) {
      showHint("Illegal move (suicide or ko/superko rule).");
      return;
    }
    showHint(rec.captured.length > 0 ? `Captured ${rec.captured.length} stone${rec.captured.length === 1 ? "" : "s"}!` : "");
    playStoneSound(rec.captured.length);
    if (matchClock) matchClock.onMoveComplete(rec.mover, game.turn, true);
    persistActive();
    renderAll();
    maybeScheduleAi();
  }

  function handlePass() {
    if (!isHumanTurn()) return;
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) return;
    if (resignConfirm) resignConfirm.reset();
    const rec = Engine.passTurn(game, true);
    if (!rec) return;
    playStoneSound(0, "pass");
    if (game.phase === "scoring") {
      if (matchClock) matchClock.stop();
      showHint("Two consecutive passes — mark any dead groups, then confirm score.");
    } else {
      showHint(`${rec.mover === "b" ? "Black" : "White"} passed.`);
      if (matchClock) matchClock.onMoveComplete(rec.mover, game.turn, true);
    }
    persistActive();
    renderAll();
    if (game.phase === "playing") maybeScheduleAi();
  }

  function maybeScheduleAi() {
    clearTimeout(aiTimer);
    if (activeReplay || game.isOver || game.phase !== "playing" || mode !== "ai" || game.turn === humanColor) {
      aiThinking = false;
      updateStatus();
      return;
    }
    aiThinking = true;
    updateStatus();
    renderControls();
    aiTimer = setTimeout(() => {
      aiThinking = false;
      if (activeReplay || game.isOver || game.phase !== "playing" || mode !== "ai" || game.turn === humanColor) return;
      const sq = Engine.chooseAiMove(game, difficulty);
      if (sq === null) {
        const rec = Engine.passTurn(game, true);
        if (game.phase === "scoring") {
          if (matchClock) matchClock.stop();
          showHint("AI passed — review territory & dead groups, then confirm score.");
        } else {
          showHint("AI passed.");
          if (matchClock && rec) matchClock.onMoveComplete(rec.mover, game.turn, true);
        }
      } else {
        const rec = Engine.makeMove(game, sq, true);
        if (rec) {
          playStoneSound(rec.captured.length);
          showHint(rec.captured.length > 0 ? `AI captured ${rec.captured.length} stone${rec.captured.length === 1 ? "" : "s"}.` : "");
          if (matchClock) matchClock.onMoveComplete(rec.mover, game.turn, true);
        }
      }
      persistActive();
      renderAll();
    }, 180);
  }

  function handleResign() {
    if (activeReplay || game.isOver) return;
    clearTimeout(aiTimer);
    aiThinking = false;
    resignedBy = mode === "ai" ? humanColor : game.turn;
    game.isOver = true;
    game.phase = "finished";
    game.winner = Engine.opponent(resignedBy);
    game.endReason = "resignation";
    game.score = null;
    playStoneSound(0, "resign");
    recordIfFinished();
    renderAll();
  }

  function handleTimeout(flaggedSide) {
    if (activeReplay || game.isOver) return;
    clearTimeout(aiTimer);
    aiThinking = false;
    timedOutBy = flaggedSide;
    game.isOver = true;
    game.phase = "finished";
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
    game = Engine.createGame(boardSize);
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
      while (game.undoStack.length > 0 && (game.phase !== "playing" || game.turn !== humanColor)) {
        Engine.undoMove(game);
      }
    } else {
      Engine.undoMove(game);
    }
    if (matchClock && matchClock.isEnabled()) {
      if (game.history.length === 0) matchClock.setPreset(timeControl);
      else if (game.phase === "playing" && !game.isOver) matchClock.resumeTurn(game.turn);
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

  passBtn.addEventListener("click", handlePass);
  confirmScoreBtn.addEventListener("click", () => {
    if (activeReplay) return;
    if (Engine.finalizeScoring(game)) {
      showHint("");
      recordIfFinished();
      renderAll();
    }
  });
  resumePlayBtn.addEventListener("click", () => {
    if (activeReplay) return;
    if (Engine.resumeFromScoring(game)) {
      showHint("Play resumed.");
      if (matchClock && matchClock.isEnabled()) matchClock.resumeTurn(game.turn);
      persistActive();
      renderAll();
      maybeScheduleAi();
    }
  });

  sizeBtns.forEach((b) => b.addEventListener("click", () => {
    if (b.disabled) return;
    const next = Number(b.dataset.size) === 13 ? 13 : 9;
    if (next === boardSize) return;
    boardSize = next;
    savePrefs();
    startNewGame();
  }));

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

  copySgfBtn.addEventListener("click", () => {
    if (!HistoryUI || !Replay) return;
    const entry = {
      game: GAME_ID,
      variant: variantId(),
      mode,
      difficulty,
      humanSide: mode === "ai" ? humanColor : null,
      winnerSide: game.winner,
      endReason: game.isOver ? (game.endReason || "score") : "playing",
      moves: game.history.slice(),
      endedAt: Date.now(),
    };
    HistoryUI.copyTextWithFeedback(copySgfBtn, () => Replay.formatGoSgf(entry), "SGF");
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
      boardSize = active.variant === "13x13" ? 13 : 9;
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
    if (matchClock && matchClock.isEnabled() && game.history.length > 0 && !game.isOver && game.phase === "playing") {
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
