(function (root) {
  "use strict";

  const UI_THEME_KEY = "vaibhav_games_ui_theme_v1";
  const BOARD_THEME_KEY = "vaibhav_games_board_theme_v1";
  const UI_THEMES = ["dark", "light"];
  const BOARD_THEMES = [
    { id: "brown", label: "Brown", light: "#f0d9b5", dark: "#b58863" },
    { id: "green", label: "Green", light: "#eeeed2", dark: "#769656" },
    { id: "blue", label: "Blue", light: "#dee3e6", dark: "#8ca2ad" },
    { id: "purple", label: "Purple", light: "#e7e2f1", dark: "#937fa6" },
    { id: "slate", label: "Slate", light: "#ced5dc", dark: "#6c7a89" },
    { id: "wood", label: "Wood", light: "#d9b88a", dark: "#8c5a32" },
    { id: "maple", label: "Maple", light: "#f6e6c5", dark: "#d1a266" },
    { id: "ocean", label: "Ocean", light: "#c9e2e6", dark: "#3a7d8c" },
    { id: "newspaper", label: "Print", light: "#f4f4f2", dark: "#b4b4b0" },
    { id: "obsidian", label: "Obsidian", light: "#5c636c", dark: "#2f343b" },
  ];
  const GAME_IDS = ["chess", "arimaa", "draughts", "shogi", "othello", "connect-four", "go", "tic-tac-toe"];

  let selectedPopoverGame = null;

  function safeGet(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      if (root.localStorage) root.localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  }

  function getUiTheme() {
    const saved = safeGet(UI_THEME_KEY);
    return UI_THEMES.includes(saved) ? saved : "dark";
  }

  function getBoardTheme() {
    const saved = safeGet(BOARD_THEME_KEY);
    return BOARD_THEMES.some((t) => t.id === saved) ? saved : "brown";
  }

  function detectActiveGameId() {
    if (typeof document !== "undefined" && document.documentElement) {
      const explicit = document.documentElement.dataset.game;
      if (explicit && GAME_IDS.includes(explicit)) return explicit;
    }
    if (typeof window !== "undefined" && window.location && typeof window.location.pathname === "string") {
      const p = window.location.pathname.toLowerCase();
      for (const id of GAME_IDS) {
        if (p.includes(`/${id}/`) || p.endsWith(`/${id}`)) return id;
      }
    }
    return null;
  }

  function updateThemeColorMeta(uiTheme) {
    if (typeof document === "undefined") return;
    const color = uiTheme === "light" ? "#edebe9" : "#161512";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", color);
  }

  function applyThemes(uiTheme, boardTheme) {
    if (typeof document === "undefined" || !document.documentElement) return;
    const ui = UI_THEMES.includes(uiTheme) ? uiTheme : getUiTheme();
    const board = BOARD_THEMES.some((t) => t.id === boardTheme) ? boardTheme : getBoardTheme();
    document.documentElement.dataset.theme = ui;
    document.documentElement.dataset.boardTheme = board;
    updateThemeColorMeta(ui);
    syncControls();
  }

  function setUiTheme(uiTheme) {
    const ui = UI_THEMES.includes(uiTheme) ? uiTheme : "dark";
    safeSet(UI_THEME_KEY, ui);
    applyThemes(ui, getBoardTheme());
  }

  function toggleUiTheme() {
    setUiTheme(getUiTheme() === "dark" ? "light" : "dark");
  }

  function setBoardTheme(boardTheme) {
    const board = BOARD_THEMES.some((t) => t.id === boardTheme) ? boardTheme : "brown";
    safeSet(BOARD_THEME_KEY, board);
    applyThemes(getUiTheme(), board);
    if (typeof document !== "undefined" && typeof CustomEvent === "function") {
      try {
        document.dispatchEvent(new CustomEvent("vaibhav:board-theme-change", { detail: { boardTheme: board } }));
      } catch {
        // ignore
      }
    }
  }

  function getPopoverPieceGame() {
    const detected = detectActiveGameId();
    if (detected) return detected;
    if (selectedPopoverGame && GAME_IDS.includes(selectedPopoverGame)) return selectedPopoverGame;
    return "chess";
  }

  function renderPieceThemeSection(container) {
    if (!container) return;
    const Pieces = root.VaibhavPieces;
    if (!Pieces || typeof Pieces.getSets !== "function") {
      container.classList.add("hidden");
      return;
    }
    container.classList.remove("hidden");
    const activeGame = detectActiveGameId();
    const gameId = getPopoverPieceGame();
    const sets = Pieces.getSets(gameId);
    const current = Pieces.getPieceTheme(gameId);

    const headerHtml = activeGame
      ? `<div class="prefs-heading">Piece theme</div>`
      : `<div class="prefs-heading-row">
           <span class="prefs-heading">Piece theme</span>
           <select class="prefs-game-select" id="prefs-piece-game-select" aria-label="Choose game for piece theme">
             ${GAME_IDS.map((id) => `<option value="${id}"${id === gameId ? " selected" : ""}>${Pieces.GAME_LABELS[id] || id}</option>`).join("")}
           </select>
         </div>`;

    const gridHtml = `<div class="piece-theme-grid">
      ${sets
        .map((s) => {
          const isActive = s.id === current;
          const preview = typeof Pieces.getPreviewHtml === "function" ? Pieces.getPreviewHtml(gameId, s.id) : "";
          return `<button type="button" class="piece-theme-btn${isActive ? " active" : ""}" data-set-piece-theme="${s.id}" data-piece-game="${gameId}" aria-pressed="${String(isActive)}" title="${s.label} pieces">
            <span class="piece-preview-box">${preview}</span>
            <span class="piece-theme-label">${s.label}</span>
          </button>`;
        })
        .join("")}
    </div>`;

    container.innerHTML = headerHtml + gridHtml;

    const selectEl = container.querySelector("#prefs-piece-game-select");
    if (selectEl) {
      selectEl.addEventListener("change", () => {
        selectedPopoverGame = selectEl.value;
        renderPieceThemeSection(container);
      });
    }

    container.querySelectorAll("[data-set-piece-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const g = btn.dataset.pieceGame;
        const t = btn.dataset.setPieceTheme;
        Pieces.setPieceTheme(g, t);
        renderPieceThemeSection(container);
      });
    });
  }

  function renderSoundPackSection(container) {
    if (!container) return;
    const Sounds = root.VaibhavSounds;
    if (!Sounds || !Array.isArray(Sounds.PACKS)) {
      container.classList.add("hidden");
      return;
    }
    container.classList.remove("hidden");
    const activePack = Sounds.getPack();
    container.innerHTML = `
      <div class="prefs-heading">Sound pack</div>
      <div class="prefs-seg prefs-seg-3">
        ${Sounds.PACKS.map(
          (p) => `<button type="button" class="prefs-seg-btn${p.id === activePack ? " active" : ""}" data-set-sound-pack="${p.id}" aria-pressed="${String(p.id === activePack)}">${p.label}</button>`
        ).join("")}
      </div>
    `;
    container.querySelectorAll("[data-set-sound-pack]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = Sounds.setPack(btn.dataset.setSoundPack);
        Sounds.play("move", { pack: next, force: true });
        renderSoundPackSection(container);
      });
    });
  }

  function syncControls() {
    if (typeof document === "undefined") return;
    const ui = getUiTheme();
    const board = getBoardTheme();

    document.querySelectorAll("[data-set-ui-theme]").forEach((btn) => {
      const active = btn.dataset.setUiTheme === ui;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    document.querySelectorAll("[data-set-board-theme]").forEach((btn) => {
      const active = btn.dataset.setBoardTheme === board;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const soundSection = document.getElementById("prefs-sound-section");
    if (soundSection) {
      const Sounds = root.VaibhavSounds;
      if (Sounds && typeof Sounds.getPack === "function") {
        const pack = Sounds.getPack();
        soundSection.querySelectorAll("[data-set-sound-pack]").forEach((btn) => {
          const active = btn.dataset.setSoundPack === pack;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-pressed", String(active));
        });
      }
    }

    const pieceSection = document.getElementById("prefs-piece-section");
    if (pieceSection && pieceSection.children.length > 0 && root.VaibhavPieces) {
      const gameId = getPopoverPieceGame();
      const activePiece = root.VaibhavPieces.getPieceTheme(gameId);
      pieceSection.querySelectorAll("[data-set-piece-theme]").forEach((btn) => {
        const active = btn.dataset.pieceGame === gameId && btn.dataset.setPieceTheme === activePiece;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    }

    const toggleBtn = document.getElementById("header-theme-toggle");
    if (toggleBtn) {
      const isDark = ui === "dark";
      toggleBtn.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
      toggleBtn.setAttribute("title", isDark ? "Light theme" : "Dark theme");
      toggleBtn.setAttribute("aria-pressed", String(!isDark));
      toggleBtn.innerHTML = isDark
        ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`
        : `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
    }
  }

  function refreshPopoverSections() {
    if (typeof document === "undefined") return;
    renderSoundPackSection(document.getElementById("prefs-sound-section"));
    renderPieceThemeSection(document.getElementById("prefs-piece-section"));
    syncControls();
  }

  function injectHeaderControls() {
    if (typeof document === "undefined") return;
    const navInner = document.querySelector(".site-nav-inner");
    if (!navInner) return;
    if (navInner.querySelector(".site-tools")) {
      refreshPopoverSections();
      return;
    }

    const tools = document.createElement("div");
    tools.className = "site-tools";

    const themeBtn = document.createElement("button");
    themeBtn.type = "button";
    themeBtn.id = "header-theme-toggle";
    themeBtn.className = "nav-icon-btn";
    themeBtn.addEventListener("click", () => toggleUiTheme());

    const prefsWrap = document.createElement("div");
    prefsWrap.className = "prefs-menu-wrap";

    const prefsBtn = document.createElement("button");
    prefsBtn.type = "button";
    prefsBtn.id = "header-prefs-btn";
    prefsBtn.className = "nav-icon-btn";
    prefsBtn.setAttribute("aria-label", "Appearance settings");
    prefsBtn.setAttribute("aria-expanded", "false");
    prefsBtn.setAttribute("aria-haspopup", "true");
    prefsBtn.setAttribute("title", "Board, Pieces & Sound");
    prefsBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

    const popover = document.createElement("div");
    popover.id = "header-prefs-popover";
    popover.className = "prefs-popover hidden";
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", "Appearance preferences");
    popover.innerHTML = `
      <div class="prefs-section">
        <div class="prefs-heading">Background</div>
        <div class="prefs-seg">
          <button type="button" class="prefs-seg-btn" data-set-ui-theme="dark">Dark</button>
          <button type="button" class="prefs-seg-btn" data-set-ui-theme="light">Light</button>
        </div>
      </div>
      <div class="prefs-section hidden" id="prefs-sound-section"></div>
      <div class="prefs-section">
        <div class="prefs-heading">Board theme</div>
        <div class="board-swatch-grid">
          ${BOARD_THEMES.map(
            (t) => `<button type="button" class="board-swatch-btn" data-set-board-theme="${t.id}" title="${t.label}" aria-label="${t.label} board theme">
              <span class="swatch-preview" style="background: linear-gradient(135deg, ${t.light} 50%, ${t.dark} 50%);"></span>
              <span class="swatch-label">${t.label}</span>
            </button>`
          ).join("")}
        </div>
      </div>
      <div class="prefs-section hidden" id="prefs-piece-section"></div>
    `;

    popover.querySelectorAll("[data-set-ui-theme]").forEach((btn) => {
      btn.addEventListener("click", () => setUiTheme(btn.dataset.setUiTheme));
    });
    popover.querySelectorAll("[data-set-board-theme]").forEach((btn) => {
      btn.addEventListener("click", () => setBoardTheme(btn.dataset.setBoardTheme));
    });

    const closePopover = () => {
      popover.classList.add("hidden");
      prefsBtn.setAttribute("aria-expanded", "false");
    };

    prefsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = popover.classList.contains("hidden");
      if (willOpen) refreshPopoverSections();
      popover.classList.toggle("hidden", !willOpen);
      prefsBtn.setAttribute("aria-expanded", String(willOpen));
    });

    document.addEventListener("click", (e) => {
      if (!popover.classList.contains("hidden") && !prefsWrap.contains(e.target)) {
        closePopover();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !popover.classList.contains("hidden")) {
        closePopover();
        prefsBtn.focus();
      }
    });

    prefsWrap.appendChild(prefsBtn);
    prefsWrap.appendChild(popover);
    tools.appendChild(themeBtn);
    tools.appendChild(prefsWrap);
    navInner.appendChild(tools);
    refreshPopoverSections();
  }

  // Apply immediately before first paint to prevent theme flash.
  applyThemes();

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", injectHeaderControls);
    } else {
      injectHeaderControls();
    }
    document.addEventListener("vaibhav:piece-theme-change", () => syncControls());
    document.addEventListener("vaibhav:sound-pack-change", () => syncControls());
    root.addEventListener("storage", (e) => {
      if (!e.key || e.key === UI_THEME_KEY || e.key === BOARD_THEME_KEY) {
        applyThemes();
      }
    });
  }

  root.VaibhavTheme = {
    UI_THEMES,
    BOARD_THEMES,
    getUiTheme,
    getBoardTheme,
    setUiTheme,
    toggleUiTheme,
    setBoardTheme,
    applyThemes,
    refreshPopover: refreshPopoverSections,
  };
})(typeof window !== "undefined" ? window : globalThis);
