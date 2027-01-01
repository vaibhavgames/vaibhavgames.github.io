(() => {
  "use strict";

  const Engine = window.ShogiEngine;
  const Storage = window.VaibhavStorage;
  const Replay = window.VaibhavReplay;
  const HistoryUI = window.VaibhavHistoryUI;
  const BoardNav = window.VaibhavBoardNav;
  const ClockMod = window.VaibhavClock;
  const Glicko2 = window.VaibhavGlicko2;

  const GAME_ID = "shogi";

  const boardEl = document.getElementById("board");
  const topHandEl = document.getElementById("top-hand");
  const bottomHandEl = document.getElementById("bottom-hand");
  const statusEl = document.getElementById("status");
  const ruleHintEl = document.getElementById("rule-hint");
  const moveListEl = document.getElementById("move-list");
  const moveCountEl = document.getElementById("move-count");
  const undoBtn = document.getElementById("undo-btn");
  const flipBtn = document.getElementById("flip-btn");
  const resignBtn = document.getElementById("resign-btn");
  const newGameBtn = document.getElementById("new-game-btn");
  const copySfenBtn = document.getElementById("copy-sfen-btn");
  const copyUsiBtn = document.getElementById("copy-usi-btn");
  const statsBtn = document.getElementById("stats-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");
  const soundIconEl = document.getElementById("sound-icon");
  const replayMountEl = document.getElementById("replay-mount");

  const promoModalEl = document.getElementById("promo-modal");
  const promoDescEl = document.getElementById("promo-desc");
  const promoYesBtn = document.getElementById("promo-yes-btn");
  const promoNoBtn = document.getElementById("promo-no-btn");
  const promoCancelBtn = document.getElementById("promo-cancel-btn");

  const modeBtns = Array.from(document.querySelectorAll("[data-mode]"));
  const diffBtns = Array.from(document.querySelectorAll("[data-difficulty]"));
  const colorBtns = Array.from(document.querySelectorAll("[data-color]"));
  const clockBtns = Array.from(document.querySelectorAll("[data-clock]"));
  const pieceBtns = Array.from(document.querySelectorAll("[data-pieces]"));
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
  let humanColor = prefs.humanColor === "w" ? "w" : "b";
  let timeControl = ClockMod ? ClockMod.normalizeTimeControl(prefs.timeControl || "off") : "off";
  const Sounds = window.VaibhavSounds || null;
  const Pieces = window.VaibhavPieces || null;
  let pieceSet = Pieces
    ? Pieces.getPieceTheme(GAME_ID)
    : (prefs.pieceSet === "kanji" ? "kanji" : "english");
  let soundEnabled = Storage ? Storage.isSoundEnabled() : true;
  let flipped = mode === "ai" && humanColor === "w";

  const ENGLISH_SHORT = {
    K: "King",
    R: "Rook",
    B: "Bish",
    G: "Gold",
    S: "Silv",
    N: "Kngt",
    L: "Lanc",
    P: "Pawn",
    "+R": "Drag",
    "+B": "Hors",
    "+S": "+Silv",
    "+N": "+Kngt",
    "+L": "+Lanc",
    "+P": "Tokin",
  };

  let game = Engine.createGame();
  let legalMovesCache = Engine.getLegalMoves(game);
  let selectedSq = null;
  let selectedHandType = null;
  let pendingPromo = null;
  let promoPrevFocusEl = null;
  let aiTimer = null;
  let aiThinking = false;
  let startedAt = Date.now();
  let gameRecorded = false;
  let resignedBy = null;
  let timedOutBy = null;
  let activeReplay = null;
  let activeReplayEntry = null;
  let activeReplayFrame = null;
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
    BoardNav.attachBoardKeyboardNav(boardEl, {
      getSize: () => 9,
      onEscape: () => {
        selectedSq = null;
        selectedHandType = null;
        renderBoard();
        updateStatus();
      },
    });
  }

  function playKomaSound(isCapture = false, kind = null) {
    if (!soundEnabled) return;
    if (Sounds) {
      if (kind) {
        Sounds.play(kind);
      } else {
        Sounds.play(isCapture ? "capture" : "drop");
      }
      return;
    }
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(isCapture ? 680 : 520, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(190, audioCtx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.09, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.07);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.08);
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
    Storage.savePreferences(GAME_ID, { mode, difficulty, humanColor, timeControl, pieceSet, soundEnabled });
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
      flipped,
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
    pieceBtns.forEach((b) => {
      const target = b.dataset.pieces;
      const active = target === "kanji"
        ? (pieceSet === "kanji" || pieceSet === "kanji2")
        : target === pieceSet;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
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
    const topSide = flipped ? "b" : "w";
    const bottomSide = flipped ? "w" : "b";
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
    const topSide = flipped ? "b" : "w";
    const bottomSide = flipped ? "w" : "b";
    topSwatch.className = `player-swatch ${topSide === "b" ? "swatch-black" : "swatch-white"}`;
    bottomSwatch.className = `player-swatch ${bottomSide === "b" ? "swatch-black" : "swatch-white"}`;

    const sideLabel = (c) => (c === "b" ? "Sente" : "Gote");
    if (mode === "ai") {
      topName.textContent = topSide === humanColor ? `You (${sideLabel(topSide)})` : `AI (${sideLabel(topSide)})`;
      bottomName.textContent = bottomSide === humanColor ? `You (${sideLabel(bottomSide)})` : `AI (${sideLabel(bottomSide)})`;
      if (Storage && Glicko2) {
        const er = Storage.getEngineRating(GAME_ID, difficulty);
        const pr = Storage.getPlayerRating(GAME_ID);
        topRating.textContent = topSide === humanColor ? (pr ? Glicko2.formatRating(pr) : "") : (er ? Glicko2.formatRating(er) : "");
        bottomRating.textContent = bottomSide === humanColor ? (pr ? Glicko2.formatRating(pr) : "") : (er ? Glicko2.formatRating(er) : "");
        topRating.classList.remove("hidden");
        bottomRating.classList.remove("hidden");
      }
    } else {
      topName.textContent = `${topSide === "b" ? "Player 1" : "Player 2"} (${sideLabel(topSide)})`;
      bottomName.textContent = `${bottomSide === "b" ? "Player 1" : "Player 2"} (${sideLabel(bottomSide)})`;
      topRating.classList.add("hidden");
      bottomRating.classList.add("hidden");
    }
  }

  function renderHandTray(container, color, handArr, interactive) {
    container.innerHTML = "";
    const counts = new Map();
    for (const t of handArr) counts.set(t, (counts.get(t) || 0) + 1);
    const ordered = Engine.HAND_ORDER.filter((t) => counts.has(t));

    if (ordered.length === 0) {
      const empty = document.createElement("span");
      empty.className = "hand-empty-label";
      empty.textContent = `${color === "b" ? "Sente" : "Gote"} hand: empty`;
      container.appendChild(empty);
      return;
    }

    for (const type of ordered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hand-piece-btn";
      const isSelected = interactive && selectedHandType === type && color === game.turn;
      if (isSelected) btn.classList.add("selected");
      btn.disabled = !interactive || color !== game.turn;
      const handLabel = Pieces
        ? Pieces.renderShogiLabel({ type, promoted: false, color }, pieceSet)
        : { main: pieceSet === "kanji" ? Engine.KANJI[type] : type, sub: pieceSet === "kanji" ? type : "", isIntl: pieceSet !== "kanji" };
      const countHtml = counts.get(type) > 1 ? `<span class="hand-count">${counts.get(type)}</span>` : "";
      btn.innerHTML = handLabel.isIntl
        ? `<span>${handLabel.main}</span>${countHtml}`
        : `${handLabel.main} <span>${type}</span>${countHtml}`;
      btn.setAttribute("aria-label", `Drop ${Engine.PIECE_NAMES[type]} (${counts.get(type)})`);
      if (!btn.disabled) {
        btn.addEventListener("click", () => {
          selectedSq = null;
          selectedHandType = selectedHandType === type ? null : type;
          renderBoard();
          updateStatus();
        });
      }
      container.appendChild(btn);
    }
  }

  function renderHands(frame = null) {
    const hands = frame ? (frame.captured || { b: [], w: [] }) : game.hands;
    const topSide = flipped ? "b" : "w";
    const bottomSide = flipped ? "w" : "b";
    const interactive = !frame && isHumanTurn();
    renderHandTray(topHandEl, topSide, hands[topSide] || [], interactive);
    renderHandTray(bottomHandEl, bottomSide, hands[bottomSide] || [], interactive);
  }

  function renderBoard(frame = null) {
    const focusSq = BoardNav ? BoardNav.captureBoardFocus(boardEl) : null;
    const state = frame && frame.fullBoard ? frame.fullBoard : game;
    const board = state.board;
    const lastSet = new Set(frame ? (frame.highlightSquares || []) : game.lastMoveSquares);
    const inCheck = Boolean(state.inCheck);

    const legalDests = new Set();
    if (!frame && isHumanTurn()) {
      if (selectedHandType) {
        for (const m of legalMovesCache) {
          if (m.kind === "drop" && m.pieceType === selectedHandType) legalDests.add(m.to);
        }
      } else if (selectedSq !== null) {
        for (const m of legalMovesCache) {
          if (m.kind === "move" && m.from === selectedSq) legalDests.add(m.to);
        }
      }
    }

    const frag = document.createDocumentFragment();
    for (let vr = 0; vr < 9; vr += 1) {
      const rowEl = document.createElement("div");
      rowEl.className = "shogi-row";
      rowEl.setAttribute("role", "row");
      for (let vc = 0; vc < 9; vc += 1) {
        const r = flipped ? 8 - vr : vr;
        const c = flipped ? 8 - vc : vc;
        const sq = Engine.coordsToSq(r, c);
        const piece = board[sq];

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "shogi-sq";
        btn.dataset.square = String(sq);
        btn.setAttribute("role", "gridcell");

        if (lastSet.has(sq)) btn.classList.add("last-move");
        if (selectedSq === sq) btn.classList.add("selected");
        if (legalDests.has(sq)) {
          btn.classList.add(piece ? "legal-cap" : "legal-dest", "clickable");
        }
        if (inCheck && piece && piece.type === "K" && piece.color === state.turn) {
          btn.classList.add("in-check");
        }
        if (!frame && isHumanTurn() && piece && piece.color === game.turn) {
          btn.classList.add("clickable");
        }

        const coord = Engine.sqToUsi(sq);
        btn.setAttribute(
          "aria-label",
          piece ? `${coord}, ${piece.color === "b" ? "Sente" : "Gote"} ${Engine.pieceName(piece)}` : `${coord}, empty`
        );

        if (piece) {
          const isBottomFacing = flipped ? piece.color === "w" : piece.color === "b";
          const key = piece.promoted ? `+${piece.type}` : piece.type;
          const info = Pieces
            ? Pieces.renderShogiLabel(piece, pieceSet)
            : {
                main: pieceSet === "kanji" ? Engine.pieceKanji(piece) : key,
                sub: pieceSet === "kanji" ? key : (ENGLISH_SHORT[key] || ""),
                isIntl: pieceSet !== "kanji",
              };
          const koma = document.createElement("span");
          koma.className = `koma${isBottomFacing ? "" : " gote"}${piece.promoted ? " promo" : ""}${info.isIntl ? " intl" : ""}${info.twoChar ? " two-char" : ""}`;
          if (info.arrows && Pieces && typeof Pieces.renderShogiMoveDotsSvg === "function") {
            const arrowWrap = document.createElement("span");
            arrowWrap.innerHTML = Pieces.renderShogiMoveDotsSvg(info.arrows);
            if (arrowWrap.firstChild) koma.appendChild(arrowWrap.firstChild);
          }
          const mainLabel = document.createElement("span");
          mainLabel.className = "koma-kanji";
          mainLabel.textContent = info.main;
          koma.appendChild(mainLabel);
          if (info.sub) {
            const sub = document.createElement("span");
            sub.className = "koma-sub";
            sub.textContent = info.sub;
            koma.appendChild(sub);
          }
          btn.appendChild(koma);
        }

        if (!frame) {
          btn.addEventListener("click", () => handleSquareClick(sq));
        }
        rowEl.appendChild(btn);
      }
      frag.appendChild(rowEl);
    }

    const coordsTopEl = document.getElementById("shogi-coords-top");
    const coordsRightEl = document.getElementById("shogi-coords-right");
    if (coordsTopEl) {
      coordsTopEl.innerHTML = "";
      for (let vc = 0; vc < 9; vc += 1) {
        const c = flipped ? 8 - vc : vc;
        const span = document.createElement("span");
        span.textContent = String(9 - c);
        coordsTopEl.appendChild(span);
      }
    }
    if (coordsRightEl) {
      coordsRightEl.innerHTML = "";
      for (let vr = 0; vr < 9; vr += 1) {
        const r = flipped ? 8 - vr : vr;
        const span = document.createElement("span");
        span.textContent = Engine.RANKS[r];
        coordsRightEl.appendChild(span);
      }
    }

    boardEl.dataset.pieceTheme = pieceSet;
    boardEl.innerHTML = "";
    boardEl.appendChild(frag);
    renderStrips();
    renderHands(frame);
    if (BoardNav) {
      if (focusSq !== null) BoardNav.restoreBoardFocus(boardEl, focusSq);
      else BoardNav.syncRovingTabindex(boardEl);
    }
  }

  function handleSquareClick(sq) {
    if (!isHumanTurn()) return;
    if (resignConfirm) resignConfirm.reset();

    // Handle drop placement
    if (selectedHandType) {
      const dropMove = legalMovesCache.find(
        (m) => m.kind === "drop" && m.pieceType === selectedHandType && m.to === sq
      );
      if (dropMove) {
        selectedHandType = null;
        commitHumanMove(dropMove);
        return;
      }
      selectedHandType = null;
    }

    // Handle moving selected board piece
    if (selectedSq !== null) {
      const matching = legalMovesCache.filter(
        (m) => m.kind === "move" && m.from === selectedSq && m.to === sq
      );
      if (matching.length === 1) {
        selectedSq = null;
        commitHumanMove(matching[0]);
        return;
      }
      if (matching.length === 2) {
        const promoMove = matching.find((m) => m.promote);
        const keepMove = matching.find((m) => !m.promote);
        openPromoDialog(promoMove, keepMove);
        return;
      }
    }

    const piece = game.board[sq];
    if (piece && piece.color === game.turn) {
      selectedSq = selectedSq === sq ? null : sq;
    } else {
      selectedSq = null;
    }
    renderBoard();
    updateStatus();
  }

  function openPromoDialog(promoMove, keepMove) {
    pendingPromo = { promoMove, keepMove };
    promoPrevFocusEl = document.activeElement;
    promoDescEl.textContent = `Promote ${Engine.PIECE_NAMES[promoMove.pieceType]} to ${Engine.PIECE_NAMES[`+${promoMove.pieceType}`]}?`;
    promoModalEl.classList.remove("hidden");
    promoYesBtn.focus();
  }

  function closePromoDialog() {
    pendingPromo = null;
    promoModalEl.classList.add("hidden");
    const prev = promoPrevFocusEl;
    promoPrevFocusEl = null;
    if (prev && prev.isConnected && typeof prev.focus === "function") {
      prev.focus();
    }
  }

  function commitHumanMove(move) {
    if (!isHumanTurn()) return;
    if (matchClock && matchClock.isEnabled() && !matchClock.flush()) return;
    const rec = Engine.makeMove(game, move, true);
    if (!rec) return;
    playKomaSound(
      Boolean(move.captured),
      game.isOver
        ? (game.winner ? "win" : "draw")
        : game.inCheck
          ? "check"
          : move.promote
            ? "promote"
            : move.captured
              ? "capture"
              : "drop"
    );
    legalMovesCache = Engine.getLegalMoves(game);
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
    aiTimer = setTimeout(() => {
      aiThinking = false;
      if (activeReplay || game.isOver || mode !== "ai" || game.turn === humanColor) return;
      const move = Engine.chooseAiMove(game, difficulty);
      if (move) {
        const rec = Engine.makeMove(game, move, true);
        if (rec) {
          playKomaSound(
            Boolean(move.captured),
            game.isOver
              ? (game.winner ? "win" : "draw")
              : game.inCheck
                ? "check"
                : move.promote
                  ? "promote"
                  : move.captured
                    ? "capture"
                    : "drop"
          );
          legalMovesCache = Engine.getLegalMoves(game);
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

  function buildResultLabel() {
    const name = (c) => (c === "b" ? "Sente" : "Gote");
    if (resignedBy) {
      const winner = Engine.opponent(resignedBy);
      const label = mode === "ai"
        ? (winner === humanColor ? "You win" : "AI wins")
        : `${name(winner)} wins`;
      return `${name(resignedBy)} resigned — ${label}`;
    }
    if (timedOutBy) {
      const winner = Engine.opponent(timedOutBy);
      const label = mode === "ai"
        ? (winner === humanColor ? "You win" : "AI wins")
        : `${name(winner)} wins`;
      return `Time out — ${label}`;
    }
    if (!game.winner) {
      return game.endReason === "repetition" ? "Draw — Sennichite (4-fold repetition)" : "Draw";
    }
    const reasonLabel = game.endReason === "stalemate" ? "No legal moves" : "Checkmate";
    if (mode === "ai") {
      return `${reasonLabel} — ${game.winner === humanColor ? "You win" : "AI wins"}`;
    }
    return `${reasonLabel} — ${name(game.winner)} wins`;
  }

  function updateStatus() {
    if (activeReplay) {
      statusEl.textContent = "Viewing saved game replay";
      ruleHintEl.classList.add("hidden");
      return;
    }
    if (game.isOver) {
      statusEl.textContent = buildResultLabel();
      ruleHintEl.classList.add("hidden");
      return;
    }
    const sideLabel = game.turn === "b" ? "Sente" : "Gote";
    if (aiThinking) {
      statusEl.textContent = `AI (${sideLabel}) is thinking…`;
    } else if (mode === "ai") {
      statusEl.textContent = game.turn === humanColor ? `Your turn (${sideLabel})` : `AI (${sideLabel}) to move`;
    } else {
      statusEl.textContent = `${sideLabel} to move`;
    }
    if (game.inCheck) {
      ruleHintEl.textContent = "Check! Escape check or capture the checking piece.";
      ruleHintEl.classList.remove("hidden");
    } else if (selectedHandType) {
      ruleHintEl.textContent = `Click a highlighted square to drop ${Engine.PIECE_NAMES[selectedHandType]}.`;
      ruleHintEl.classList.remove("hidden");
    } else {
      ruleHintEl.classList.add("hidden");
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
      endReason: game.endReason || "checkmate",
      resultLabel: buildResultLabel(),
      moveCount: game.history.length,
      moves: game.history.slice(),
      finalBoard: Engine.snapshotBoard(game.board),
      startedAt,
      endedAt: Date.now(),
    });
    Storage.clearActiveGame(GAME_ID);
    renderRatings();
  }

  function handleResign() {
    if (activeReplay || game.isOver) return;
    closePromoDialog();
    clearTimeout(aiTimer);
    aiThinking = false;
    resignedBy = mode === "ai" ? humanColor : game.turn;
    game.isOver = true;
    game.winner = Engine.opponent(resignedBy);
    game.endReason = "resignation";
    playKomaSound(false, "resign");
    recordIfFinished();
    renderAll();
  }

  function handleTimeout(flaggedSide) {
    if (activeReplay || game.isOver) return;
    closePromoDialog();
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
    closePromoDialog();
    clearTimeout(aiTimer);
    aiThinking = false;
    if (resignConfirm) resignConfirm.reset();
    selectedSq = null;
    selectedHandType = null;
    game = Engine.createGame();
    legalMovesCache = Engine.getLegalMoves(game);
    flipped = mode === "ai" && humanColor === "w";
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
    closePromoDialog();
    if (resignConfirm) resignConfirm.reset();
    selectedSq = null;
    selectedHandType = null;
    if (mode === "ai") {
      Engine.undoMove(game);
      while (game.undoStack.length > 0 && game.turn !== humanColor) {
        Engine.undoMove(game);
      }
    } else {
      Engine.undoMove(game);
    }
    legalMovesCache = Engine.getLegalMoves(game);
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
    activeReplayEntry = null;
    activeReplayFrame = null;
    replayBoardBar = null;
    replayMountEl.classList.add("hidden");
    replayMountEl.innerHTML = "";
  }

  function startBoardReplay(entry) {
    if (!Replay) return;
    const timeline = Replay.buildReplayTimeline(entry);
    if (!timeline.ok || timeline.frames.length < 2) return;
    closePromoDialog();
    clearTimeout(aiTimer);
    aiThinking = false;
    if (resignConfirm) resignConfirm.reset();
    exitReplay();
    activeReplayEntry = entry;
    activeReplay = Replay.createReplayPlayer({
      timeline,
      initialIndex: 0,
      onFrame: (frame) => {
        activeReplayFrame = frame;
        renderBoard(frame);
      },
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

  promoYesBtn.addEventListener("click", () => {
    if (!pendingPromo) return;
    const move = pendingPromo.promoMove;
    closePromoDialog();
    selectedSq = null;
    commitHumanMove(move);
  });

  promoNoBtn.addEventListener("click", () => {
    if (!pendingPromo) return;
    const move = pendingPromo.keepMove;
    closePromoDialog();
    selectedSq = null;
    commitHumanMove(move);
  });

  if (promoCancelBtn) {
    promoCancelBtn.addEventListener("click", closePromoDialog);
  }
  promoModalEl.addEventListener("click", (e) => {
    if (e.target === promoModalEl) closePromoDialog();
  });
  document.addEventListener("keydown", (e) => {
    if (promoModalEl.classList.contains("hidden")) return;
    if (e.key === "Escape") {
      closePromoDialog();
      return;
    }
    if (e.key === "Tab") {
      const focusables = [promoYesBtn, promoNoBtn, promoCancelBtn].filter(Boolean);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !promoModalEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !promoModalEl.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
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

  pieceBtns.forEach((b) => b.addEventListener("click", () => {
    const next = b.dataset.pieces === "kanji" ? "kanji" : "english";
    pieceSet = Pieces ? Pieces.setPieceTheme(GAME_ID, next) : next;
    savePrefs();
    renderControls();
    renderBoard();
  }));

  undoBtn.addEventListener("click", handleUndo);
  flipBtn.addEventListener("click", () => {
    flipped = !flipped;
    if (activeReplay) {
      activeReplay.emitCurrent();
    } else {
      persistActive();
      renderBoard();
    }
    renderClocks();
  });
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

  copySfenBtn.addEventListener("click", () => {
    if (!HistoryUI) return;
    HistoryUI.copyTextWithFeedback(
      copySfenBtn,
      () => (activeReplay && activeReplayFrame && activeReplayFrame.sfen ? activeReplayFrame.sfen : Engine.gameToSfen(game)),
      "SFEN"
    );
  });

  copyUsiBtn.addEventListener("click", () => {
    if (!HistoryUI || !Replay) return;
    HistoryUI.copyTextWithFeedback(
      copyUsiBtn,
      () => {
        if (activeReplay && activeReplayEntry) {
          return Replay.formatShogiUsi(activeReplayEntry);
        }
        return Replay.formatShogiUsi({
          game: GAME_ID,
          mode,
          difficulty,
          humanSide: mode === "ai" ? humanColor : null,
          winnerSide: game.winner,
          endReason: game.isOver ? (game.endReason || "checkmate") : "playing",
          moves: game.history.slice(),
          endedAt: Date.now(),
        });
      },
      "USI"
    );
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
      humanColor = active.humanColor === "w" ? "w" : "b";
      timeControl = ClockMod ? ClockMod.normalizeTimeControl(active.timeControl || "off") : "off";
      flipped = typeof active.flipped === "boolean" ? active.flipped : (mode === "ai" && humanColor === "w");
      startedAt = Number.isFinite(active.startedAt) ? active.startedAt : Date.now();
      game = Engine.restoreGame(active.game);
      legalMovesCache = Engine.getLegalMoves(game);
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
      pieceSet = Pieces ? Pieces.getPieceTheme(GAME_ID) : pieceSet;
      renderControls();
      if (activeReplay) activeReplay.emitCurrent();
      else renderBoard();
    }
  });
})();
