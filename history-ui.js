(function (root) {
  "use strict";

  const Storage = root.VaibhavStorage;

  const ENGINE_ASSETS = {
    arimaa: { globalKey: "ArimaaEngine", src: "arimaa/engine.js" },
    chess: { globalKey: "ChessEngine", src: "chess/engine.js" },
    "connect-four": { globalKey: "ConnectFourEngine", src: "connect-four/engine.js" },
    draughts: { globalKey: "DraughtsEngine", src: "draughts/engine.js" },
    go: { globalKey: "GoEngine", src: "go/engine.js" },
    othello: { globalKey: "OthelloEngine", src: "othello/engine.js" },
    shogi: { globalKey: "ShogiEngine", src: "shogi/engine.js" },
  };
  const scriptLoadPromises = new Map();

  function getReplay() {
    return root.VaibhavReplay || null;
  }

  function getSiteRootUrl() {
    if (typeof document === "undefined") return "";
    const manifestLink = document.querySelector('link[rel="manifest"]');
    return manifestLink ? new URL("./", manifestLink.href).href : new URL("/", root.location.href).href;
  }

  function loadScriptOnce(relPath) {
    if (typeof document === "undefined") return Promise.resolve();
    const url = new URL(relPath, getSiteRootUrl()).href;
    if (scriptLoadPromises.has(url)) return scriptLoadPromises.get(url);

    const existing = Array.from(document.scripts || []).find((s) => s.src === url);
    if (existing && (existing.dataset.loaded === "1" || existing.readyState === "complete")) {
      const resolved = Promise.resolve();
      scriptLoadPromises.set(url, resolved);
      return resolved;
    }

    const promise = new Promise((resolve, reject) => {
      const script = existing || document.createElement("script");
      script.async = false;
      script.addEventListener(
        "load",
        () => {
          script.dataset.loaded = "1";
          resolve();
        },
        { once: true }
      );
      script.addEventListener(
        "error",
        () => {
          scriptLoadPromises.delete(url);
          reject(new Error(`Failed to load ${relPath}`));
        },
        { once: true }
      );
      if (!existing) {
        script.src = url;
        (document.head || document.body || document.documentElement).appendChild(script);
      }
    });

    scriptLoadPromises.set(url, promise);
    return promise;
  }

  function hasReplayDependencies(gameId) {
    if (!getReplay()) return false;
    const spec = ENGINE_ASSETS[gameId];
    return !spec || Boolean(root[spec.globalKey]);
  }

  async function ensureReplayDependencies(gameId) {
    const tasks = [];
    if (!getReplay()) {
      tasks.push(loadScriptOnce("replay.js"));
    }
    const spec = ENGINE_ASSETS[gameId];
    if (spec && !root[spec.globalKey]) {
      tasks.push(loadScriptOnce(spec.src));
    }
    if (tasks.length === 0) return true;
    await Promise.all(tasks);
    return hasReplayDependencies(gameId);
  }

  const CHESS_UNICODE = {
    wK: "♔", wQ: "♕", wR: "♖", wB: "♗", wN: "♘", wP: "♙",
    bK: "♚", bQ: "♛", bR: "♜", bB: "♝", bN: "♞", bP: "♟",
  };

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getGlicko2() {
    return root.VaibhavGlicko2 || null;
  }

  function formatRatingText(ratingObj) {
    const G = getGlicko2();
    if (G && typeof G.formatRating === "function") return G.formatRating(ratingObj);
    const r = Math.round(Number.isFinite(ratingObj?.rating) ? ratingObj.rating : 1500);
    const rd = Number.isFinite(ratingObj?.rd) ? ratingObj.rd : 500;
    return rd > 110 ? `${r}?` : String(r);
  }

  function formatDeltaText(delta) {
    if (!Number.isFinite(delta)) return "";
    const rounded = Math.round(delta);
    if (rounded > 0) return `+${rounded}`;
    return String(rounded);
  }

  function deltaClass(delta) {
    if (!Number.isFinite(delta) || Math.round(delta) === 0) return "flat";
    return delta > 0 ? "up" : "down";
  }

  function renderDeltaPill(delta) {
    if (!Number.isFinite(delta)) return "";
    return `<span class="rating-delta ${deltaClass(delta)}">${escapeHtml(formatDeltaText(delta))}</span>`;
  }

  function renderRatingSparkline(ratingHistory, totalRatedGames) {
    if (!Array.isArray(ratingHistory) || ratingHistory.length === 0) {
      return "";
    }
    const showBaseline = !Number.isFinite(totalRatedGames) || totalRatedGames <= ratingHistory.length;
    const pts = showBaseline
      ? [1500, ...ratingHistory.map((p) => Math.round(p.rating))]
      : ratingHistory.map((p) => Math.round(p.rating));
    if (pts.length < 2) return "";
    const width = 260;
    const height = 46;
    const padX = 4;
    const padY = 5;
    const minVal = Math.min(...pts);
    const maxVal = Math.max(...pts);
    const span = Math.max(20, maxVal - minVal);
    const coords = pts.map((v, idx) => {
      const x = padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const y = padY + (1 - (v - minVal) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const last = coords[coords.length - 1].split(",");
    return `
      <div class="rating-sparkline-wrap" aria-label="Rating progression from ${minVal} to ${maxVal}">
        <svg viewBox="0 0 ${width} ${height}" class="rating-sparkline" preserveAspectRatio="none" aria-hidden="true">
          <polyline fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${coords.join(" ")}" />
          <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="currentColor" />
        </svg>
      </div>
    `;
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return "0s";
    const totalSec = Math.round(ms / 1000);
    if (totalSec < 60) return `${totalSec}s`;
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins < 60) return `${mins}m ${secs}s`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hours}h ${remMins}m`;
  }

  function formatDate(ts) {
    if (!Number.isFinite(ts)) return "—";
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleString();
    }
  }

  function formatWinRate(wins, losses) {
    const decided = wins + losses;
    if (decided === 0) return "—";
    return `${Math.round((wins / decided) * 100)}%`;
  }

  function capitalize(str) {
    if (!str) return "";
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function outcomeBadge(entry) {
    if (entry.outcomeForUser === "win") return { cls: "win", text: "Win" };
    if (entry.outcomeForUser === "loss") return { cls: "loss", text: "Loss" };
    if (entry.outcomeForUser === "p1_win") return { cls: "pvp", text: "P1 Win" };
    if (entry.outcomeForUser === "p2_win") return { cls: "pvp", text: "P2 Win" };
    return { cls: "draw", text: "Draw" };
  }

  function formatDifficultyLabel(diff, gameId = null) {
    const s = String(diff || "4");
    if (/^[1-8]$/.test(s)) {
      if (s === "8" && gameId === "tic-tac-toe") return "Level 8 (Unbeatable)";
      return `Level ${s}`;
    }
    if (s === "hard" && gameId === "tic-tac-toe") return "Unbeatable";
    return capitalize(s);
  }

  function modeBadgeText(entry) {
    const parts = [];
    if (entry.variant) parts.push(capitalize(entry.variant));
    if (entry.mode === "ai") {
      const d = String(entry.difficulty || "4");
      const dLabel = /^[1-8]$/.test(d) ? `Lvl ${d}` : capitalize(d);
      parts.push(`vs AI (${dLabel})`);
    } else {
      parts.push("2 Players");
    }
    return parts.join(" • ");
  }

  const SHOGI_KANJI = {
    K: "玉", R: "飛", B: "角", G: "金", S: "銀", N: "桂", L: "香", P: "歩",
    "+R": "龍", "+B": "馬", "+S": "全", "+N": "圭", "+L": "杏", "+P": "と",
  };

  function formatMovesText(entry) {
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    if (moves.length === 0) return "No moves recorded.";
    if (
      entry.game === "chess" ||
      entry.game === "draughts" ||
      entry.game === "othello" ||
      entry.game === "connect-four" ||
      entry.game === "shogi" ||
      entry.game === "go"
    ) {
      const lines = [];
      for (let i = 0; i < moves.length; i += 2) {
        const num = Math.floor(i / 2) + 1;
        const m1 = moves[i] || "";
        const m2 = moves[i + 1] ? ` ${moves[i + 1]}` : "";
        lines.push(`${num}. ${m1}${m2}`);
      }
      return lines.join("\n");
    }
    if (entry.game === "arimaa") {
      return moves.join("\n");
    }
    return moves.map((m, i) => `${i + 1}. ${m}`).join("\n");
  }

  function renderBoardSnapshot(gameId, fb, highlightSquares = []) {
    if (!fb) return "";
    const hiSet = new Set(Array.isArray(highlightSquares) ? highlightSquares : []);
    const Pieces = root.VaibhavPieces || null;

    if (gameId === "tic-tac-toe" && Array.isArray(fb)) {
      const cells = fb
        .map((mark, sq) => {
          const cls = mark === "X" ? "ttt-x" : mark === "O" ? "ttt-o" : "";
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          const inner = mark && Pieces && typeof Pieces.renderTicTacToeMark === "function"
            ? Pieces.renderTicTacToeMark(mark)
            : escapeHtml(mark || "");
          return `<div class="mini-ttt-cell ${cls}${hi}">${inner}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-ttt" aria-label="Tic-Tac-Toe board">${cells}</div></div>`;
    }

    if (gameId === "chess" && Array.isArray(fb) && fb.length === 64) {
      const cells = fb
        .map((code, sq) => {
          const row = Math.floor(sq / 8);
          const col = sq % 8;
          const dark = (row + col) % 2 === 1;
          const symbol = code
            ? (Pieces && typeof Pieces.renderChessPiece === "function"
                ? Pieces.renderChessPiece(code[0], code[1])
                : CHESS_UNICODE[code] || "")
            : "";
          const pieceCls = code ? (code[0] === "w" ? "chess-w" : "chess-b") : "";
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          return `<div class="mini-sq ${dark ? "dark" : "light"} ${pieceCls}${hi}">${symbol}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-grid-8" aria-label="Chess board">${cells}</div></div>`;
    }

    if (gameId === "draughts" && fb && Array.isArray(fb.cells)) {
      const size = fb.size === 10 ? 10 : 8;
      const cells = fb.cells
        .map((code, sq) => {
          const row = Math.floor(sq / size);
          const col = sq % size;
          const dark = (row + col) % 2 === 1;
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          let inner = "";
          if (code) {
            const isWhite = code[0] === "w";
            const isKing = code[1] === "K";
            inner = Pieces && typeof Pieces.renderDraughtsPiece === "function"
              ? Pieces.renderDraughtsPiece(isWhite ? "w" : "b", isKing)
              : `<span class="mini-disc ${isWhite ? "white" : "black"}${isKing ? " king" : ""}"></span>`;
          }
          return `<div class="mini-sq ${dark ? "dark" : "light"}${hi}">${inner}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board ${size === 10 ? "mini-grid-10" : "mini-grid-8"}" aria-label="Draughts board">${cells}</div></div>`;
    }

    if (gameId === "arimaa" && Array.isArray(fb) && fb.length === 64) {
      const traps = new Set([18, 21, 42, 45]);
      const cells = fb
        .map((ch, sq) => {
          const row = Math.floor(sq / 8);
          const col = sq % 8;
          const dark = (row + col) % 2 === 1;
          const isTrap = traps.has(sq);
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          let inner = "";
          if (ch) {
            const isGold = ch === ch.toUpperCase();
            inner = `<span class="mini-arimaa ${isGold ? "gold" : "silver"}">${escapeHtml(ch.toUpperCase())}</span>`;
          }
          return `<div class="mini-sq ${dark ? "dark" : "light"}${isTrap ? " trap" : ""}${hi}">${inner}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-grid-8" aria-label="Arimaa board">${cells}</div></div>`;
    }

    if (gameId === "othello" && Array.isArray(fb) && fb.length === 64) {
      const othelloTheme = Pieces ? Pieces.getPieceTheme("othello") : "classic";
      const cells = fb
        .map((ch, sq) => {
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          const label = othelloTheme === "letter" ? (ch === "w" ? "W" : "B") : "";
          const inner = ch
            ? `<span class="mini-disc ${ch === "w" ? "white" : "black"}">${label}</span>`
            : "";
          return `<div class="mini-othello-sq${hi}">${inner}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-othello-board" aria-label="Othello board">${cells}</div></div>`;
    }

    if (gameId === "connect-four" && Array.isArray(fb) && fb.length === 42) {
      const c4Theme = Pieces ? Pieces.getPieceTheme("connect-four") : "classic";
      const cells = fb
        .map((ch, sq) => {
          const cls = ch === "r" ? " r" : ch === "y" ? " y" : "";
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          const label = ch && c4Theme === "letter" ? (ch === "r" ? "R" : "Y") : "";
          return `<div class="mini-c4-slot${cls}${hi}">${label}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-c4-board" aria-label="Connect Four board">${cells}</div></div>`;
    }

    if (gameId === "shogi" && Array.isArray(fb) && fb.length === 81) {
      const shogiPieceSet = Pieces
        ? Pieces.getPieceTheme("shogi")
        : (Storage ? Storage.getPreferences("shogi").pieceSet : "english");
      const cells = fb
        .map((tok, sq) => {
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          if (!tok) return `<div class="mini-shogi-sq${hi}"></div>`;
          const isGote = tok === tok.toLowerCase();
          const up = tok.toUpperCase();
          const isPromo = up.startsWith("+");
          const info = Pieces && typeof Pieces.renderShogiLabel === "function"
            ? Pieces.renderShogiLabel(tok, shogiPieceSet)
            : { main: shogiPieceSet === "kanji" ? (SHOGI_KANJI[up] || up.replace("+", "")) : up, twoChar: false };
          return `<div class="mini-shogi-sq${isGote ? " gote" : ""}${isPromo ? " promo" : ""}${info.twoChar ? " two-char" : ""}${hi}">${escapeHtml(info.main)}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-grid-9" aria-label="Shogi board">${cells}</div></div>`;
    }

    if (gameId === "go" && fb && Array.isArray(fb.cells)) {
      const size = fb.size === 13 ? 13 : 9;
      const goTheme = Pieces ? Pieces.getPieceTheme("go") : "classic";
      const cells = fb.cells
        .map((ch, sq) => {
          const hi = hiSet.has(sq) ? " replay-hi" : "";
          const label = goTheme === "letter" ? (ch === "b" ? "B" : "W") : "";
          const inner = ch ? `<span class="mini-go-stone ${ch === "b" ? "b" : "w"}">${label}</span>` : "";
          return `<div class="mini-go-sq${hi}">${inner}</div>`;
        })
        .join("");
      return `<div class="mini-board-wrap"><div class="mini-board mini-go-board ${size === 13 ? "mini-grid-13" : "mini-grid-9"}" aria-label="Go board">${cells}</div></div>`;
    }

    return "";
  }

  function renderMiniBoard(entry) {
    return renderBoardSnapshot(entry.game, entry.finalBoard, []);
  }

  function renderMovesListHtml(entry, interactiveReplay = false) {
    const moves = Array.isArray(entry.moves) ? entry.moves : [];
    if (moves.length === 0) {
      return `<div class="move-empty">No moves recorded for this game.</div>`;
    }

    const renderCell = (text, ply) => {
      if (!text) return `<span></span>`;
      if (!interactiveReplay) return `<span>${escapeHtml(text)}</span>`;
      return `<button type="button" class="replay-move-btn" data-replay-ply="${ply}">${escapeHtml(text)}</button>`;
    };

    if (
      entry.game === "chess" ||
      entry.game === "draughts" ||
      entry.game === "othello" ||
      entry.game === "connect-four" ||
      entry.game === "shogi" ||
      entry.game === "go"
    ) {
      const rows = [];
      for (let i = 0; i < moves.length; i += 2) {
        const num = Math.floor(i / 2) + 1;
        const m1 = renderCell(moves[i] || "", i + 1);
        const m2 = renderCell(moves[i + 1] || "", i + 2);
        rows.push(
          `<li class="detail-move-row"><span class="move-num">${num}.</span>${m1}${m2}</li>`
        );
      }
      return `<ol class="detail-moves-ol">${rows.join("")}</ol>`;
    }

    if (entry.game === "arimaa") {
      const rows = moves.map((line, idx) => {
        const inner = interactiveReplay
          ? `<button type="button" class="replay-move-btn replay-move-line-btn" data-replay-ply="${idx + 1}">${escapeHtml(line)}</button>`
          : escapeHtml(line);
        return `<li class="detail-move-line">${inner}</li>`;
      });
      return `<ol class="detail-moves-ol">${rows.join("")}</ol>`;
    }

    const rows = moves.map((m, idx) => {
      const inner = interactiveReplay
        ? `<button type="button" class="replay-move-btn replay-move-line-btn" data-replay-ply="${idx + 1}"><span class="move-num">${idx + 1}.</span> ${escapeHtml(m)}</button>`
        : `<span class="move-num">${idx + 1}.</span> ${escapeHtml(m)}`;
      return `<li class="detail-move-line">${inner}</li>`;
    });
    return `<ol class="detail-moves-ol">${rows.join("")}</ol>`;
  }

  function createConfirmAction(btn, options = {}) {
    if (!btn) return { reset: () => {}, isArmed: () => false };
    const defaultLabel = options.defaultLabel || btn.textContent.trim();
    const confirmLabel = options.confirmLabel || `Confirm ${defaultLabel}?`;
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 4000;
    let armed = false;
    let timerId = null;

    function reset() {
      armed = false;
      clearTimeout(timerId);
      timerId = null;
      btn.textContent = defaultLabel;
      btn.classList.remove("confirm-armed");
      btn.removeAttribute("aria-label");
    }

    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      if (!armed) {
        armed = true;
        btn.textContent = confirmLabel;
        btn.classList.add("confirm-armed");
        btn.setAttribute("aria-label", `${confirmLabel} Click again to confirm`);
        clearTimeout(timerId);
        timerId = setTimeout(reset, timeoutMs);
        return;
      }
      reset();
      if (typeof options.onConfirm === "function") {
        options.onConfirm();
      }
    });

    return { reset, isArmed: () => armed };
  }

  async function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  function resetCopyFeedback(btn, fallbackLabel) {
    if (!btn) return;
    clearTimeout(btn._copyFeedbackTimer);
    btn._copyFeedbackTimer = null;
    const baseLabel = btn.dataset.baseLabel || fallbackLabel;
    if (baseLabel) {
      btn.textContent = baseLabel;
    }
  }

  async function copyTextWithFeedback(btn, textOrFn, defaultLabel) {
    if (!btn) return;
    const baseLabel = defaultLabel || btn.dataset.baseLabel || btn.textContent;
    btn.dataset.baseLabel = baseLabel;
    try {
      const text = typeof textOrFn === "function" ? textOrFn() : textOrFn;
      await copyText(String(text ?? ""));
      btn.textContent = "Copied!";
    } catch {
      btn.textContent = "Copy failed";
    }
    clearTimeout(btn._copyFeedbackTimer);
    btn._copyFeedbackTimer = setTimeout(() => {
      if (btn.isConnected) btn.textContent = baseLabel;
    }, 1500);
  }

  function getFocusableInModal(modalEl) {
    if (!modalEl) return [];
    const selector = [
      "a[href]",
      "button:not(:disabled)",
      "input:not(:disabled)",
      "select:not(:disabled)",
      "textarea:not(:disabled)",
      '[tabindex]:not([tabindex="-1"])',
    ].join(", ");
    return Array.from(modalEl.querySelectorAll(selector)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
  }

  function triggerJsonDownload(filename, text) {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function ensureModalRoot() {
    let backdrop = document.getElementById("vh-stats-modal-backdrop");
    if (backdrop) return backdrop;

    backdrop = document.createElement("div");
    backdrop.id = "vh-stats-modal-backdrop";
    backdrop.className = "stats-modal-backdrop hidden";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "vh-stats-modal-title");
    backdrop.innerHTML = `
      <div class="stats-modal" id="vh-stats-modal">
        <header class="stats-modal-header">
          <div class="stats-modal-title-wrap">
            <span class="stats-modal-icon" id="vh-stats-modal-icon" aria-hidden="true"></span>
            <div>
              <h2 id="vh-stats-modal-title">Stats &amp; History</h2>
              <p class="stats-modal-sub" id="vh-stats-modal-sub">Saved locally in your browser</p>
            </div>
          </div>
          <button type="button" class="icon-btn" id="vh-stats-close-btn" aria-label="Close stats and history">✕</button>
        </header>
        <div class="stats-tabs" id="vh-stats-tabs" role="tablist">
          <button type="button" class="stats-tab active" data-tab="stats" role="tab" aria-selected="true">Stats</button>
          <button type="button" class="stats-tab" data-tab="history" role="tab" aria-selected="false">Saved Games (<span id="vh-history-tab-count">0</span>)</button>
        </div>
        <div class="stats-modal-body" id="vh-stats-modal-body"></div>
        <footer class="stats-modal-footer" id="vh-stats-modal-footer"></footer>
      </div>
    `;

    document.body.appendChild(backdrop);

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        closeModal();
      }
    });

    document.getElementById("vh-stats-close-btn").addEventListener("click", closeModal);
    document.addEventListener("keydown", (e) => {
      if (backdrop.classList.contains("hidden")) return;
      if (e.key === "Escape") {
        closeModal();
        return;
      }
      if (e.key === "Tab") {
        const modalEl = document.getElementById("vh-stats-modal");
        const focusables = getFocusableInModal(modalEl);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (!modalState.replayPlayer || modalState.tab !== "history" || !modalState.selectedEntryId) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        modalState.replayPlayer.prev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        modalState.replayPlayer.next();
      } else if (e.key === "Home") {
        e.preventDefault();
        modalState.replayPlayer.first();
      } else if (e.key === "End") {
        e.preventDefault();
        modalState.replayPlayer.last();
      } else if (e.key === " ") {
        const tag = document.activeElement && document.activeElement.tagName;
        const id = document.activeElement && document.activeElement.id;
        if (tag === "BUTTON" && id !== "vh-replay-play-btn") return;
        e.preventDefault();
        modalState.replayPlayer.toggle();
      }
    });

    return backdrop;
  }

  let modalState = {
    gameId: null,
    tab: "stats",
    filterMode: "all",
    selectedEntryId: null,
    replayLoadFailedForId: null,
    confirmReset: false,
    onUpdate: null,
    onReplayOnBoard: null,
    replayPlayer: null,
    previousFocusEl: null,
  };

  function stopModalReplay() {
    if (modalState.replayPlayer) {
      modalState.replayPlayer.destroy();
      modalState.replayPlayer = null;
    }
  }

  function closeModal() {
    stopModalReplay();
    modalState.activeSnapshotRefresh = null;
    const backdrop = document.getElementById("vh-stats-modal-backdrop");
    if (backdrop) {
      backdrop.classList.add("hidden");
    }
    modalState.confirmReset = false;
    const prev = modalState.previousFocusEl;
    modalState.previousFocusEl = null;
    if (prev && prev.isConnected && typeof prev.focus === "function") {
      prev.focus();
    }
  }

  function renderModalFooter(footerEl, gameId, meta) {
    footerEl.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="vh-export-btn">Export Backup</button>
      <button type="button" class="btn btn-danger btn-sm" id="vh-reset-game-btn">${
        modalState.confirmReset ? "Click Again to Confirm Reset" : `Reset ${meta.name} Data`
      }</button>
    `;

    document.getElementById("vh-export-btn").addEventListener("click", () => {
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerJsonDownload(`vaibhav-games-backup-${dateStr}.json`, Storage.exportAllData());
    });

    document.getElementById("vh-reset-game-btn").addEventListener("click", () => {
      if (!modalState.confirmReset) {
        modalState.confirmReset = true;
        renderModalContent();
        clearTimeout(modalState.confirmResetTimer);
        modalState.confirmResetTimer = setTimeout(() => {
          if (modalState.confirmReset) {
            modalState.confirmReset = false;
            const backdrop = document.getElementById("vh-stats-modal-backdrop");
            if (backdrop && !backdrop.classList.contains("hidden")) {
              renderModalContent();
            }
          }
        }, 4000);
        return;
      }
      clearTimeout(modalState.confirmResetTimer);
      Storage.clearGameData(gameId, { stats: true, history: true, active: false });
      modalState.confirmReset = false;
      modalState.selectedEntryId = null;
      renderModalContent();
      if (typeof modalState.onUpdate === "function") modalState.onUpdate();
    });
  }

  function renderModalContent() {
    stopModalReplay();
    const gameId = modalState.gameId;
    if (!gameId || !Storage) return;

    const meta = Object.prototype.hasOwnProperty.call(Storage.GAME_META, gameId)
      ? Storage.GAME_META[gameId]
      : { name: gameId, icon: "🎮" };
    const stats = Storage.getStats(gameId);
    const history = Storage.getHistory(gameId);

    document.getElementById("vh-stats-modal-icon").textContent = meta.icon;
    document.getElementById("vh-stats-modal-title").textContent = `${meta.name} — Stats & History`;
    document.getElementById("vh-history-tab-count").textContent = String(history.length);

    const tabsEl = document.getElementById("vh-stats-tabs");
    tabsEl.querySelectorAll(".stats-tab").forEach((btn) => {
      const active = btn.dataset.tab === modalState.tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    const bodyEl = document.getElementById("vh-stats-modal-body");
    const footerEl = document.getElementById("vh-stats-modal-footer");

    if (modalState.tab === "stats") {
      const avgMoves = stats.gamesPlayed > 0 ? Math.round((stats.totalMoves / stats.gamesPlayed) * 10) / 10 : 0;
      const winRate = formatWinRate(stats.wins, stats.losses);

      const diffKeys = ["1", "2", "3", "4", "5", "6", "7", "8"];
      for (const legacyDiff of ["easy", "medium", "hard"]) {
        if (stats.byDifficulty[legacyDiff] && stats.byDifficulty[legacyDiff].played > 0) {
          diffKeys.push(legacyDiff);
        }
      }
      const rating = stats.rating || { rating: 1500, rd: 500, vol: 0.09, games: 0, peakRating: 1500, lastDelta: null };
      const engineRatings = stats.engineRatings || {};
      const ratingHist = Array.isArray(stats.ratingHistory) ? stats.ratingHistory : [];
      const isProv = Number.isFinite(rating.rd) ? rating.rd > 110 : true;
      const peakVal = Math.round(Number.isFinite(rating.peakRating) ? rating.peakRating : rating.rating);
      const rdVal = Math.round(Number.isFinite(rating.rd) ? rating.rd : 500);
      const volVal = Number.isFinite(rating.vol) ? rating.vol.toFixed(3) : "0.090";

      const diffRows = diffKeys
        .map((diff) => {
          const b = stats.byDifficulty[diff] || { played: 0, wins: 0, losses: 0, draws: 0 };
          const er = engineRatings[diff];
          const label = formatDifficultyLabel(diff, gameId);
          const erHtml = er
            ? `<span class="breakdown-rating" title="Glicko-2 RD ±${Math.round(er.rd)}">${escapeHtml(formatRatingText(er))}${renderDeltaPill(er.lastDelta)}</span>`
            : "";
          return `
            <div class="breakdown-row">
              <span class="breakdown-name">${escapeHtml(label)} ${erHtml}</span>
              <span class="breakdown-metrics">${b.played} played • ${b.wins}W / ${b.losses}L / ${b.draws}D</span>
            </div>
          `;
        })
        .join("");

      let variantHtml = "";
      if (gameId === "draughts" || gameId === "go") {
        const variantDefs = gameId === "go"
          ? [["9x9", "9×9 Board"], ["13x13", "13×13 Board"]]
          : [["international", "International 10×10"]];
        const heading = gameId === "go" ? "By Board Size" : "By Ruleset";
        const vRows = variantDefs
          .map(([v, label]) => {
            const b = stats.byVariant[v] || {
              played: 0,
              aiPlayed: 0,
              wins: 0,
              losses: 0,
              draws: 0,
              pvpPlayed: 0,
              p1Wins: 0,
              p2Wins: 0,
              pvpDraws: 0,
            };
            const aiPart = `${b.wins}W / ${b.losses}L / ${b.draws}D`;
            const metrics = b.pvpPlayed > 0
              ? `${b.played} played • AI ${aiPart} • 2P ${b.p1Wins} P1 / ${b.p2Wins} P2 / ${b.pvpDraws}D`
              : `${b.played} played • ${aiPart}`;
            return `
              <div class="breakdown-row">
                <span class="breakdown-name">${label}</span>
                <span class="breakdown-metrics">${metrics}</span>
              </div>
            `;
          })
          .join("");
        variantHtml = `
          <div class="breakdown-block">
            <h3>${heading}</h3>
            <div class="breakdown-list">${vRows}</div>
          </div>
        `;
      }

      bodyEl.innerHTML = `
        <div class="rating-summary-card">
          <div class="rating-summary-main">
            <div class="rating-summary-left">
              <span class="rating-summary-label">Glicko-2 Rating ${isProv ? '<span class="rating-prov-tag">Provisional</span>' : ""}</span>
              <div class="rating-summary-value-row">
                <strong class="rating-summary-value">${escapeHtml(formatRatingText(rating))}</strong>
                ${renderDeltaPill(rating.lastDelta)}
              </div>
              <span class="rating-summary-meta">RD ±${rdVal} • σ ${volVal} • Peak ${peakVal} • ${rating.games || 0} rated</span>
            </div>
            ${renderRatingSparkline(ratingHist, rating.games)}
          </div>
        </div>

        <div class="stat-grid">
          <div class="stat-tile">
            <span class="stat-value">${stats.gamesPlayed}</span>
            <span class="stat-label">Games Played</span>
          </div>
          <div class="stat-tile accent-win">
            <span class="stat-value">${stats.wins}</span>
            <span class="stat-label">Wins vs AI</span>
          </div>
          <div class="stat-tile accent-loss">
            <span class="stat-value">${stats.losses}</span>
            <span class="stat-label">Losses vs AI</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">${stats.draws}</span>
            <span class="stat-label">Draws vs AI</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">${winRate}</span>
            <span class="stat-label">Win Rate vs AI</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">${stats.currentStreak} / ${stats.bestStreak}</span>
            <span class="stat-label">Streak (Now / Best)</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">${avgMoves}</span>
            <span class="stat-label">Avg Moves / Game</span>
          </div>
          <div class="stat-tile">
            <span class="stat-value">${formatDuration(stats.totalDurationMs)}</span>
            <span class="stat-label">Total Play Time</span>
          </div>
        </div>

        <div class="breakdown-block">
          <h3>vs AI by Difficulty</h3>
          <div class="breakdown-list">${diffRows}</div>
        </div>

        <div class="breakdown-block">
          <h3>2 Players Local</h3>
          <div class="breakdown-list">
            <div class="breakdown-row">
              <span class="breakdown-name">Pass &amp; Play</span>
              <span class="breakdown-metrics">${stats.byMode.pvp.played} played • ${stats.byMode.pvp.p1Wins} P1 / ${stats.byMode.pvp.p2Wins} P2 / ${stats.byMode.pvp.draws}D</span>
            </div>
          </div>
        </div>
        ${variantHtml}
      `;
    } else if (modalState.selectedEntryId) {
      const entry = history.find((e) => e.id === modalState.selectedEntryId);
      if (!entry) {
        modalState.selectedEntryId = null;
        renderModalContent();
        return;
      }

      if (!hasReplayDependencies(gameId) && modalState.replayLoadFailedForId !== entry.id) {
        const loadingEntryId = entry.id;
        bodyEl.innerHTML = `<div class="saved-empty">Loading replay viewer…</div>`;
        renderModalFooter(footerEl, gameId, meta);
        ensureReplayDependencies(gameId)
          .catch(() => false)
          .then((ok) => {
            const backdrop = document.getElementById("vh-stats-modal-backdrop");
            if (!backdrop || backdrop.classList.contains("hidden")) return;
            if (modalState.gameId !== gameId || modalState.tab !== "history" || modalState.selectedEntryId !== loadingEntryId) {
              return;
            }
            if (!ok) {
              modalState.replayLoadFailedForId = loadingEntryId;
            }
            renderModalContent();
          });
        return;
      }

      const Replay = getReplay();
      const timeline = Replay ? Replay.buildReplayTimeline(entry) : null;
      const canReplay = Boolean(timeline && timeline.ok && timeline.frames.length > 1);
      const maxReplayIndex = canReplay ? timeline.frames.length - 1 : 0;
      const badge = outcomeBadge(entry);

      const replayControlsHtml = canReplay
        ? `
          <div class="replay-panel" aria-label="Replay controls">
            <div class="replay-readout" id="vh-replay-readout"></div>
            <input type="range" class="replay-scrubber" id="vh-replay-scrubber" min="0" max="${maxReplayIndex}" value="${maxReplayIndex}" aria-label="Replay move position">
            <div class="replay-controls-row">
              <button type="button" class="btn btn-secondary btn-sm" id="vh-replay-first" title="Jump to start" aria-label="Jump to start">⏮</button>
              <button type="button" class="btn btn-secondary btn-sm" id="vh-replay-prev" title="Previous move" aria-label="Previous move">‹</button>
              <button type="button" class="btn btn-primary btn-sm replay-play-btn" id="vh-replay-play-btn" aria-label="Play or pause replay">▶ Replay</button>
              <button type="button" class="btn btn-secondary btn-sm" id="vh-replay-next" title="Next move" aria-label="Next move">›</button>
              <button type="button" class="btn btn-secondary btn-sm" id="vh-replay-last" title="Jump to end" aria-label="Jump to end">⏭</button>
              <button type="button" class="btn btn-secondary btn-sm replay-speed-btn" id="vh-replay-speed-btn" title="Playback speed">1×</button>
            </div>
          </div>
        `
        : "";

      const fullBoardBtnHtml = canReplay
        ? `<button type="button" class="btn btn-primary btn-sm" id="vh-full-board-replay-btn">Replay on Board</button>`
        : "";
      const notationBtnsHtml =
        entry.game === "chess" && Replay
          ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-pgn-btn">Copy PGN</button>${
              timeline && timeline.ok && timeline.frames.length > 0
                ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-fen-btn">Copy FEN</button>`
                : ""
            }`
          : entry.game === "draughts" && Replay
            ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-pdn-btn">Copy PDN</button>`
            : entry.game === "arimaa" && Replay && typeof Replay.formatArimaaNotation === "function"
              ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-arimaa-btn">Copy Log</button>`
              : entry.game === "othello" && Replay && typeof Replay.formatOthelloTranscript === "function"
                ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-othello-btn">Copy Log</button>`
                : entry.game === "connect-four" && Replay && typeof Replay.formatConnectFourNotation === "function"
                  ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-c4-btn">Copy Log</button>`
                  : entry.game === "shogi" && Replay && typeof Replay.formatShogiUsi === "function"
                    ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-shogi-btn">Copy USI</button>${
                        timeline && timeline.ok && timeline.frames.length > 0
                          ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-sfen-btn">Copy SFEN</button>`
                          : ""
                      }`
                    : entry.game === "go" && Replay && typeof Replay.formatGoSgf === "function"
                      ? `<button type="button" class="btn btn-secondary btn-sm" id="vh-copy-sgf-btn">Copy SGF</button>`
                      : "";

      bodyEl.innerHTML = `
        <div class="game-detail-card">
          <div class="detail-top-row">
            <button type="button" class="btn btn-secondary btn-sm" id="vh-back-to-list">← All Saved Games</button>
            <span class="outcome-pill ${badge.cls}">${escapeHtml(badge.text)}</span>
          </div>
          <div class="detail-summary">
            <h3>${escapeHtml(entry.resultLabel)}</h3>
            <p class="detail-meta">
              ${escapeHtml(modeBadgeText(entry))} • ${escapeHtml(entry.moveCount)} ${entry.game === "arimaa" ? (entry.moveCount === 1 ? "turn" : "turns") : (entry.moveCount === 1 ? "move" : "moves")} • ${formatDuration(entry.durationMs)} • ${escapeHtml(formatDate(entry.endedAt))}
            </p>
            ${
              entry.ratingChange
                ? `<div class="detail-rating-row">
                    <span>You: <strong>${escapeHtml(entry.ratingChange.playerBefore)} → ${escapeHtml(entry.ratingChange.playerAfter)}</strong> ${renderDeltaPill(entry.ratingChange.playerDelta)}</span>
                    <span>AI Lvl ${escapeHtml(entry.difficulty || "4")}: <strong>${escapeHtml(entry.ratingChange.engineBefore)} → ${escapeHtml(entry.ratingChange.engineAfter)}</strong> ${renderDeltaPill(entry.ratingChange.engineDelta)}</span>
                  </div>`
                : ""
            }
          </div>
          <div id="vh-replay-board-wrap">
            ${renderMiniBoard(entry)}
          </div>
          ${replayControlsHtml}
          <div class="detail-moves-header">
            <span>Recorded Moves</span>
            <div class="detail-moves-actions">
              ${fullBoardBtnHtml}
              <button type="button" class="btn btn-secondary btn-sm" id="vh-copy-moves-btn">Copy Moves</button>
              ${notationBtnsHtml}
              <button type="button" class="btn btn-danger btn-sm" id="vh-delete-entry-btn">Delete</button>
            </div>
          </div>
          <div class="detail-moves-box" id="vh-detail-moves-box">
            ${renderMovesListHtml(entry, canReplay)}
          </div>
        </div>
      `;

      if (canReplay) {
        const boardWrap = document.getElementById("vh-replay-board-wrap");
        const readoutEl = document.getElementById("vh-replay-readout");
        const scrubberEl = document.getElementById("vh-replay-scrubber");
        const firstBtn = document.getElementById("vh-replay-first");
        const prevBtn = document.getElementById("vh-replay-prev");
        const playBtn = document.getElementById("vh-replay-play-btn");
        const nextBtn = document.getElementById("vh-replay-next");
        const lastBtn = document.getElementById("vh-replay-last");
        const speedBtn = document.getElementById("vh-replay-speed-btn");
        const movesBox = document.getElementById("vh-detail-moves-box");

        const player = Replay.createReplayPlayer({
          timeline,
          initialIndex: maxReplayIndex,
          onFrame: (frame, idx) => {
            modalState.activeSnapshotRefresh = () => {
              if (boardWrap && boardWrap.isConnected) {
                boardWrap.innerHTML = renderBoardSnapshot(entry.game, frame.board, frame.highlightSquares);
              }
            };
            modalState.activeSnapshotRefresh();
            if (movesBox && movesBox.isConnected) {
              movesBox.querySelectorAll(".replay-move-btn.active").forEach((el) => el.classList.remove("active"));
              if (idx > 0) {
                const activeBtn = movesBox.querySelector(`.replay-move-btn[data-replay-ply="${idx}"]`);
                if (activeBtn) {
                  activeBtn.classList.add("active");
                  activeBtn.scrollIntoView({ block: "nearest" });
                }
              }
            }
          },
          onStateChange: (st) => {
            if (!scrubberEl || !scrubberEl.isConnected) return;
            scrubberEl.value = String(st.index);
            readoutEl.textContent = Replay.formatReadoutText(entry, st);
            firstBtn.disabled = st.index <= 0;
            prevBtn.disabled = st.index <= 0;
            nextBtn.disabled = st.index >= st.maxIndex;
            lastBtn.disabled = st.index >= st.maxIndex;
            speedBtn.textContent = `${st.speed}×`;
            if (st.playing) {
              playBtn.textContent = "⏸ Pause";
            } else if (st.index >= st.maxIndex || st.index === 0) {
              playBtn.textContent = "▶ Replay";
            } else {
              playBtn.textContent = "▶ Play";
            }
          },
        });

        modalState.replayPlayer = player;
        player.emitCurrent();

        firstBtn.addEventListener("click", () => player.first());
        prevBtn.addEventListener("click", () => player.prev());
        playBtn.addEventListener("click", () => player.toggle());
        nextBtn.addEventListener("click", () => player.next());
        lastBtn.addEventListener("click", () => player.last());
        speedBtn.addEventListener("click", () => player.cycleSpeed());
        scrubberEl.addEventListener("input", (e) => player.goTo(Number(e.target.value)));

        movesBox.querySelectorAll(".replay-move-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            player.goTo(Number(btn.dataset.replayPly));
          });
        });

        const fullBoardBtn = document.getElementById("vh-full-board-replay-btn");
        if (fullBoardBtn) {
          fullBoardBtn.addEventListener("click", () => {
            const onReplay = modalState.onReplayOnBoard;
            closeModal();
            if (typeof onReplay === "function") {
              onReplay(entry);
            } else if (meta.path) {
              window.location.href = `${meta.path}?replay=${encodeURIComponent(entry.id)}`;
            }
          });
        }
      }

      document.getElementById("vh-back-to-list").addEventListener("click", () => {
        modalState.selectedEntryId = null;
        modalState.replayLoadFailedForId = null;
        renderModalContent();
      });

      const copyBtn = document.getElementById("vh-copy-moves-btn");
      copyBtn.addEventListener("click", () => {
        const text = `${meta.name} — ${entry.resultLabel}\n${modeBadgeText(entry)}\n\n${formatMovesText(entry)}`;
        copyTextWithFeedback(copyBtn, text, "Copy Moves");
      });

      const copyPgnBtn = document.getElementById("vh-copy-pgn-btn");
      if (copyPgnBtn && Replay) {
        copyPgnBtn.addEventListener("click", () => {
          copyTextWithFeedback(copyPgnBtn, () => Replay.formatChessPgn(entry), "Copy PGN");
        });
      }

      const copyFenBtn = document.getElementById("vh-copy-fen-btn");
      if (copyFenBtn && timeline && timeline.ok) {
        copyFenBtn.addEventListener("click", () => {
          copyTextWithFeedback(
            copyFenBtn,
            () => {
              const idx = modalState.replayPlayer
                ? modalState.replayPlayer.getIndex()
                : timeline.frames.length - 1;
              const frame = timeline.frames[idx] || timeline.frames[timeline.frames.length - 1];
              return (frame && frame.fen) || "";
            },
            "Copy FEN"
          );
        });
      }

      const copyPdnBtn = document.getElementById("vh-copy-pdn-btn");
      if (copyPdnBtn && Replay) {
        copyPdnBtn.addEventListener("click", () => {
          copyTextWithFeedback(copyPdnBtn, () => Replay.formatDraughtsPdn(entry), "Copy PDN");
        });
      }

      const copyArimaaBtn = document.getElementById("vh-copy-arimaa-btn");
      if (copyArimaaBtn && Replay && typeof Replay.formatArimaaNotation === "function") {
        copyArimaaBtn.addEventListener("click", () => {
          copyTextWithFeedback(copyArimaaBtn, () => Replay.formatArimaaNotation(entry), "Copy Log");
        });
      }

      const copyOthelloBtn = document.getElementById("vh-copy-othello-btn");
      if (copyOthelloBtn && Replay && typeof Replay.formatOthelloTranscript === "function") {
        copyOthelloBtn.addEventListener("click", () => {
          copyTextWithFeedback(copyOthelloBtn, () => Replay.formatOthelloTranscript(entry), "Copy Log");
        });
      }

      const copyC4Btn = document.getElementById("vh-copy-c4-btn");
      if (copyC4Btn && Replay && typeof Replay.formatConnectFourNotation === "function") {
        copyC4Btn.addEventListener("click", () => {
          copyTextWithFeedback(copyC4Btn, () => Replay.formatConnectFourNotation(entry), "Copy Log");
        });
      }

      const copyShogiBtn = document.getElementById("vh-copy-shogi-btn");
      if (copyShogiBtn && Replay && typeof Replay.formatShogiUsi === "function") {
        copyShogiBtn.addEventListener("click", () => {
          copyTextWithFeedback(copyShogiBtn, () => Replay.formatShogiUsi(entry), "Copy USI");
        });
      }

      const copySfenBtn = document.getElementById("vh-copy-sfen-btn");
      if (copySfenBtn && timeline && timeline.ok) {
        copySfenBtn.addEventListener("click", () => {
          copyTextWithFeedback(
            copySfenBtn,
            () => {
              const idx = modalState.replayPlayer
                ? modalState.replayPlayer.getIndex()
                : timeline.frames.length - 1;
              const frame = timeline.frames[idx] || timeline.frames[timeline.frames.length - 1];
              return (frame && frame.sfen) || "";
            },
            "Copy SFEN"
          );
        });
      }

      const copySgfBtn = document.getElementById("vh-copy-sgf-btn");
      if (copySgfBtn && Replay && typeof Replay.formatGoSgf === "function") {
        copySgfBtn.addEventListener("click", () => {
          copyTextWithFeedback(copySgfBtn, () => Replay.formatGoSgf(entry), "Copy SGF");
        });
      }

      document.getElementById("vh-delete-entry-btn").addEventListener("click", () => {
        Storage.deleteHistoryEntry(gameId, entry.id);
        modalState.selectedEntryId = null;
        renderModalContent();
        if (typeof modalState.onUpdate === "function") modalState.onUpdate();
      });
    } else {
      const filtered = history.filter((e) => {
        if (modalState.filterMode === "all") return true;
        return e.mode === modalState.filterMode;
      });

      const listHtml =
        filtered.length === 0
          ? `<div class="saved-empty">No saved ${modalState.filterMode === "all" ? "" : modalState.filterMode.toUpperCase() + " "}games yet. Finish a game to record its moves and result!</div>`
          : filtered
              .map((entry) => {
                const badge = outcomeBadge(entry);
                const unit = entry.game === "arimaa" ? (entry.moveCount === 1 ? "turn" : "turns") : (entry.moveCount === 1 ? "move" : "moves");
                return `
                  <button type="button" class="saved-game-item" data-entry-id="${escapeHtml(entry.id)}">
                    <div class="saved-game-main">
                      <span class="outcome-pill ${badge.cls}">${escapeHtml(badge.text)}</span>
                      <span class="saved-game-title">${escapeHtml(entry.resultLabel)}</span>
                      ${entry.ratingChange ? renderDeltaPill(entry.ratingChange.playerDelta) : ""}
                    </div>
                    <div class="saved-game-meta">
                      <span>${escapeHtml(modeBadgeText(entry))}</span>
                      <span>${escapeHtml(entry.moveCount)} ${unit} • ${formatDuration(entry.durationMs)} • ${escapeHtml(formatDate(entry.endedAt))}</span>
                    </div>
                  </button>
                `;
              })
              .join("");

      bodyEl.innerHTML = `
        <div class="history-filter-bar">
          <div class="segmented" role="group" aria-label="Filter saved games">
            <button type="button" class="seg-btn ${modalState.filterMode === "all" ? "active" : ""}" data-filter="all">All (${history.length})</button>
            <button type="button" class="seg-btn ${modalState.filterMode === "ai" ? "active" : ""}" data-filter="ai">vs AI</button>
            <button type="button" class="seg-btn ${modalState.filterMode === "pvp" ? "active" : ""}" data-filter="pvp">2 Players</button>
          </div>
        </div>
        <div class="saved-games-list">${listHtml}</div>
      `;

      bodyEl.querySelectorAll("[data-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          modalState.filterMode = btn.dataset.filter;
          renderModalContent();
        });
      });

      bodyEl.querySelectorAll("[data-entry-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          modalState.selectedEntryId = btn.dataset.entryId;
          renderModalContent();
        });
      });
    }

    renderModalFooter(footerEl, gameId, meta);
  }

  function openGameModal(gameId, options = {}) {
    if (!Storage) return;
    stopModalReplay();
    const backdrop = ensureModalRoot();
    const wasHidden = backdrop.classList.contains("hidden");
    const prevFocus = wasHidden ? document.activeElement : modalState.previousFocusEl;
    modalState = {
      gameId,
      tab: options.initialTab || "stats",
      filterMode: "all",
      selectedEntryId: options.initialEntryId || null,
      replayLoadFailedForId: null,
      confirmReset: false,
      onUpdate: options.onUpdate || null,
      onReplayOnBoard: options.onReplayOnBoard || null,
      replayPlayer: null,
      previousFocusEl: prevFocus || null,
    };

    const tabsEl = document.getElementById("vh-stats-tabs");
    tabsEl.querySelectorAll(".stats-tab").forEach((btn) => {
      btn.onclick = () => {
        modalState.tab = btn.dataset.tab;
        modalState.selectedEntryId = null;
        modalState.replayLoadFailedForId = null;
        modalState.confirmReset = false;
        renderModalContent();
      };
    });

    renderModalContent();
    backdrop.classList.remove("hidden");
    document.getElementById("vh-stats-close-btn").focus();
  }

  function initArcadeHub() {
    if (!Storage) return;

    const hubSection = document.getElementById("arcade-stats-hub");
    if (!hubSection) return;

    let confirmClearAll = false;
    let confirmClearAllTimer = null;
    let statusNote = "";
    let offlineStatus = { checked: false, supported: Boolean(root.VaibhavPWA), ready: false, caching: false, progress: "" };

    function renderHub() {
      const allStats = Storage.getAllStats();
      const agg = Storage.getAggregateStats();
      const recent = Storage.getAllHistory(15);

      // Update game cards with saved badges & resume hint
      for (const gameId of Storage.GAME_IDS) {
        const badgeEl = document.getElementById(`card-stats-${gameId}`);
        const ctaEl = document.getElementById(`card-cta-${gameId}`);
        const s = allStats[gameId];
        const resumable = Storage.hasResumableGame(gameId);

        if (badgeEl) {
          const parts = [];
          if (s.rating) {
            parts.push(formatRatingText(s.rating));
          }
          if (s.gamesPlayed > 0) {
            const wr = formatWinRate(s.wins, s.losses);
            parts.push(`${s.gamesPlayed} played`);
            if (wr !== "—") parts.push(`${wr} win`);
          }
          if (resumable) {
            parts.push("Saved");
          }
          if (parts.length > 0) {
            badgeEl.textContent = parts.join(" • ");
            badgeEl.classList.remove("hidden");
          } else {
            badgeEl.textContent = "";
            badgeEl.classList.add("hidden");
          }
        }

        if (ctaEl) {
          const name = Storage.GAME_META[gameId].name;
          ctaEl.textContent = resumable ? `Resume ${name}` : `Play ${name}`;
        }
      }

      const winRate = formatWinRate(agg.wins, agg.losses);
      const recentHtml =
        recent.length === 0
          ? `<div class="saved-empty">No completed games saved yet. Play any game above and your stats, moves, and results will appear here automatically.</div>`
          : recent
              .map((entry) => {
                const meta = Object.prototype.hasOwnProperty.call(Storage.GAME_META, entry.game)
                  ? Storage.GAME_META[entry.game]
                  : { name: entry.game, icon: "🎮" };
                const badge = outcomeBadge(entry);
                const unit = entry.game === "arimaa" ? (entry.moveCount === 1 ? "turn" : "turns") : (entry.moveCount === 1 ? "move" : "moves");
                return `
                  <button type="button" class="saved-game-item hub-recent-item" data-game="${escapeHtml(entry.game)}" data-entry-id="${escapeHtml(entry.id)}">
                    <div class="saved-game-main">
                      <span class="hub-game-pill">${meta.icon} ${escapeHtml(meta.name)}</span>
                      <span class="outcome-pill ${badge.cls}">${escapeHtml(badge.text)}</span>
                      <span class="saved-game-title">${escapeHtml(entry.resultLabel)}</span>
                      ${entry.ratingChange ? renderDeltaPill(entry.ratingChange.playerDelta) : ""}
                    </div>
                    <div class="saved-game-meta">
                      <span>${escapeHtml(modeBadgeText(entry))}</span>
                      <span>${escapeHtml(entry.moveCount)} ${unit} • ${formatDuration(entry.durationMs)} • ${escapeHtml(formatDate(entry.endedAt))}</span>
                    </div>
                  </button>
                `;
              })
              .join("");

      const soundOn = typeof Storage.isSoundEnabled === "function" ? Storage.isSoundEnabled() : true;
      hubSection.innerHTML = `
        <div class="hub-stats-card">
          <div class="hub-stats-header">
            <div>
              <h2>Your Browser Stats &amp; Game History</h2>
              <p>Saved locally on this device — resume active games anytime or inspect past moves.</p>
            </div>
            <div class="hub-data-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="hub-sound-btn" aria-pressed="${String(soundOn)}" title="${soundOn ? "Mute sound across all games" : "Unmute sound across all games"}">${soundOn ? "Sound: On" : "Sound: Off"}</button>
              ${
                offlineStatus.supported
                  ? `<button type="button" class="btn btn-secondary btn-sm" id="hub-offline-btn" ${
                      offlineStatus.ready || offlineStatus.caching ? "disabled" : ""
                    }>${
                      offlineStatus.caching
                        ? escapeHtml(offlineStatus.progress || "Caching AI...")
                        : offlineStatus.ready
                          ? "Offline AI Ready ✓"
                          : "Download Offline AI"
                    }</button>`
                  : ""
              }
              <button type="button" class="btn btn-secondary btn-sm" id="hub-export-btn">Export JSON</button>
              <label class="btn btn-secondary btn-sm hub-import-label" for="hub-import-input">Import JSON</label>
              <input type="file" id="hub-import-input" accept=".json,application/json" class="sr-only">
              <button type="button" class="btn btn-danger btn-sm" id="hub-clear-btn">${
                confirmClearAll ? "Confirm Clear All" : "Clear All Data"
              }</button>
            </div>
          </div>
          ${statusNote ? `<div class="hub-status-note" role="status">${escapeHtml(statusNote)}</div>` : ""}
          <div class="stat-grid hub-stat-grid">
            <div class="stat-tile">
              <span class="stat-value">${agg.gamesPlayed}</span>
              <span class="stat-label">Total Games</span>
            </div>
            <div class="stat-tile accent-win">
              <span class="stat-value">${agg.wins}</span>
              <span class="stat-label">Wins vs AI</span>
            </div>
            <div class="stat-tile">
              <span class="stat-value">${winRate}</span>
              <span class="stat-label">Win Rate vs AI</span>
            </div>
            <div class="stat-tile">
              <span class="stat-value">${agg.bestStreak}</span>
              <span class="stat-label">Best Win Streak</span>
            </div>
            <div class="stat-tile">
              <span class="stat-value">${agg.totalMoves}</span>
              <span class="stat-label">Total Moves</span>
            </div>
            <div class="stat-tile">
              <span class="stat-value">${formatDuration(agg.totalDurationMs)}</span>
              <span class="stat-label">Total Play Time</span>
            </div>
          </div>
          <div class="hub-breakdowns-block">
            <span class="hub-breakdowns-label">Per-Game Stats &amp; Replays</span>
            <div class="hub-per-game-btns">
              ${Storage.GAME_IDS.map((id) => {
                const m = Storage.GAME_META[id];
                const rText = allStats[id] && allStats[id].rating ? ` • ${formatRatingText(allStats[id].rating)}` : "";
                return `<button type="button" class="btn btn-secondary btn-sm" data-open-game="${id}" aria-label="View ${escapeHtml(m.name)} stats and saved games">${m.icon} ${m.name}<span class="hub-btn-rating">${escapeHtml(rText)}</span></button>`;
              }).join("")}
            </div>
          </div>
          <div class="hub-recent-header">
            <h3>Recent Completed Games</h3>
          </div>
          <div class="saved-games-list hub-recent-list">${recentHtml}</div>
        </div>
      `;

      const soundBtn = document.getElementById("hub-sound-btn");
      if (soundBtn && typeof Storage.setSoundEnabled === "function") {
        soundBtn.addEventListener("click", () => {
          const next = !(typeof Storage.isSoundEnabled === "function" ? Storage.isSoundEnabled() : true);
          Storage.setSoundEnabled(next);
          statusNote = next ? "Sound effects enabled across all games." : "Sound effects muted across all games.";
          renderHub();
        });
      }

      const offlineBtn = document.getElementById("hub-offline-btn");
      if (offlineBtn && root.VaibhavPWA) {
        offlineBtn.addEventListener("click", async () => {
          if (offlineStatus.caching || offlineStatus.ready) return;
          offlineStatus.caching = true;
          offlineStatus.progress = "Caching AI...";
          renderHub();
          try {
            const res = await root.VaibhavPWA.cacheOfflineEngines((done, total) => {
              offlineStatus.progress = `Caching AI (${done}/${total})...`;
              const btn = document.getElementById("hub-offline-btn");
              if (btn) btn.textContent = offlineStatus.progress;
            });
            if (res && res.ok) {
              offlineStatus.ready = true;
              statusNote = "All WebAssembly AI engines cached for offline play!";
            } else {
              statusNote = (res && res.error) || "Could not cache offline engines.";
            }
          } catch (err) {
            statusNote = (err && err.message) || "Could not cache offline engines.";
          } finally {
            offlineStatus.caching = false;
            renderHub();
          }
        });
      }

      document.getElementById("hub-export-btn").addEventListener("click", () => {
        const dateStr = new Date().toISOString().slice(0, 10);
        triggerJsonDownload(`vaibhav-games-backup-${dateStr}.json`, Storage.exportAllData());
        statusNote = "Exported browser stats and game history backup.";
        renderHub();
      });

      document.getElementById("hub-import-input").addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const res = Storage.importAllData(String(reader.result || ""));
          statusNote = res.ok
            ? `Imported backup successfully (${res.totalGames} saved games).`
            : res.error || "Import failed.";
          clearTimeout(confirmClearAllTimer);
          confirmClearAll = false;
          renderHub();
        };
        reader.onerror = () => {
          statusNote = "Could not read backup file.";
          clearTimeout(confirmClearAllTimer);
          confirmClearAll = false;
          renderHub();
        };
        reader.readAsText(file);
      });

      document.getElementById("hub-clear-btn").addEventListener("click", () => {
        if (!confirmClearAll) {
          confirmClearAll = true;
          statusNote = "Click 'Confirm Clear All' to erase all saved stats, history, and in-progress games.";
          clearTimeout(confirmClearAllTimer);
          confirmClearAllTimer = setTimeout(() => {
            if (confirmClearAll) {
              confirmClearAll = false;
              statusNote = "";
              renderHub();
            }
          }, 4000);
          renderHub();
          return;
        }
        clearTimeout(confirmClearAllTimer);
        Storage.clearAllData();
        confirmClearAll = false;
        statusNote = "Cleared all local game data.";
        renderHub();
      });

      hubSection.querySelectorAll("[data-open-game]").forEach((btn) => {
        btn.addEventListener("click", () => {
          openGameModal(btn.dataset.openGame, {
            initialTab: "stats",
            onUpdate: renderHub,
          });
        });
      });

      hubSection.querySelectorAll(".hub-recent-item").forEach((btn) => {
        btn.addEventListener("click", () => {
          openGameModal(btn.dataset.game, {
            initialTab: "history",
            initialEntryId: btn.dataset.entryId,
            onUpdate: renderHub,
          });
        });
      });
    }

    renderHub();

    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", () => renderHub());
      window.addEventListener("storage", (e) => {
        if (!e.key || e.key === Storage.STORAGE_KEY) renderHub();
      });
    }

    if (root.VaibhavPWA && typeof root.VaibhavPWA.checkOfflineEngines === "function") {
      root.VaibhavPWA.checkOfflineEngines().then((res) => {
        if (res && res.supported !== false) {
          offlineStatus.checked = true;
          offlineStatus.ready = Boolean(res.ready);
          renderHub();
        }
      }).catch(() => {});
    }
  }

  function bindSoundSync(onSync) {
    if (!Storage || typeof Storage.isSoundEnabled !== "function" || typeof onSync !== "function") {
      return;
    }
    const sync = () => onSync(Storage.isSoundEnabled());
    if (typeof window !== "undefined") {
      window.addEventListener("pageshow", sync);
      window.addEventListener("storage", (e) => {
        if (!e.key || e.key === Storage.STORAGE_KEY) sync();
      });
    }
  }

  if (typeof document !== "undefined") {
    const refreshModalSnapshot = () => {
      if (typeof modalState.activeSnapshotRefresh === "function") {
        modalState.activeSnapshotRefresh();
      }
    };
    document.addEventListener("vaibhav:piece-theme-change", refreshModalSnapshot);
    document.addEventListener("vaibhav:board-theme-change", refreshModalSnapshot);
  }

  root.VaibhavHistoryUI = {
    openGameModal,
    initArcadeHub,
    bindSoundSync,
    formatDuration,
    formatDate,
    formatMovesText,
    copyTextWithFeedback,
    resetCopyFeedback,
    createConfirmAction,
  };
})(typeof window !== "undefined" ? window : globalThis);
