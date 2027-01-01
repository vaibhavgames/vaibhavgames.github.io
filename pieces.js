(function (root) {
  "use strict";

  const STORAGE_KEY = "vaibhav_games_piece_themes_v1";

  const SETS = {
    chess: [
      { id: "cburnett", label: "CBurnett" },
      { id: "letter", label: "Letters" },
      { id: "merida", label: "Merida" },
      { id: "geometric", label: "Geometric" },
      { id: "neo", label: "Neo" },
      { id: "outline", label: "Outline" },
    ],
    arimaa: [
      { id: "classic", label: "Classic" },
      { id: "letter", label: "Letters" },
      { id: "minimal", label: "Minimal" },
      { id: "bold", label: "Bold" },
      { id: "wooden", label: "Wood" },
    ],
    draughts: [
      { id: "classic", label: "Classic" },
      { id: "flat", label: "Flat" },
      { id: "letter", label: "Letters" },
      { id: "wood", label: "Wood" },
      { id: "contrast", label: "Contrast" },
    ],
    shogi: [
      { id: "english", label: "English" },
      { id: "kanji", label: "Kanji" },
      { id: "kanji2", label: "2-Kanji" },
      { id: "letter", label: "Letters" },
      { id: "symbol", label: "Arrows" },
    ],
    othello: [
      { id: "classic", label: "Classic" },
      { id: "flat", label: "Flat" },
      { id: "letter", label: "Letters" },
      { id: "wood", label: "Wood" },
      { id: "contrast", label: "Contrast" },
    ],
    "connect-four": [
      { id: "classic", label: "Classic" },
      { id: "flat", label: "Flat" },
      { id: "letter", label: "Letters" },
      { id: "pattern", label: "Pattern" },
      { id: "glass", label: "Glass" },
    ],
    go: [
      { id: "classic", label: "Classic" },
      { id: "flat", label: "Flat" },
      { id: "letter", label: "Letters" },
      { id: "jade", label: "Jade" },
      { id: "contrast", label: "Contrast" },
    ],
    "tic-tac-toe": [
      { id: "classic", label: "Classic" },
      { id: "letter", label: "Letters" },
      { id: "brush", label: "Brush" },
      { id: "neon", label: "Neon" },
      { id: "minimal", label: "Minimal" },
    ],
  };

  const DEFAULTS = {
    chess: "cburnett",
    arimaa: "classic",
    draughts: "classic",
    shogi: "english",
    othello: "classic",
    "connect-four": "classic",
    go: "classic",
    "tic-tac-toe": "classic",
  };

  const GAME_LABELS = {
    chess: "Chess",
    arimaa: "Arimaa",
    draughts: "Draughts",
    shogi: "Shogi",
    othello: "Othello",
    "connect-four": "Connect 4",
    go: "Go",
    "tic-tac-toe": "Tic-Tac-Toe",
  };

  function safeReadMap() {
    try {
      const raw = root.localStorage ? root.localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function safeWriteMap(map) {
    try {
      if (root.localStorage) {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
      }
    } catch {
      // ignore storage errors
    }
  }

  function getSets(gameId) {
    return SETS[gameId] ? SETS[gameId].slice() : [];
  }

  function isValidTheme(gameId, themeId) {
    const sets = SETS[gameId];
    return Boolean(sets && sets.some((s) => s.id === themeId));
  }

  function getPieceTheme(gameId) {
    if (!SETS[gameId]) return "classic";
    const map = safeReadMap();
    const saved = map[gameId];
    if (isValidTheme(gameId, saved)) return saved;

    // One-time migration for existing Shogi users who saved pieceSet in VaibhavStorage.
    if (gameId === "shogi" && !Object.prototype.hasOwnProperty.call(map, "shogi")) {
      const Storage = root.VaibhavStorage;
      if (Storage && typeof Storage.getPreferences === "function") {
        try {
          const prefs = Storage.getPreferences("shogi");
          if (prefs && isValidTheme("shogi", prefs.pieceSet)) {
            map.shogi = prefs.pieceSet;
            safeWriteMap(map);
            return prefs.pieceSet;
          }
        } catch {
          // ignore
        }
      }
    }
    return DEFAULTS[gameId] || "classic";
  }

  function setPieceTheme(gameId, themeId) {
    if (!SETS[gameId]) return "classic";
    const next = isValidTheme(gameId, themeId) ? themeId : DEFAULTS[gameId];
    const map = safeReadMap();
    map[gameId] = next;
    safeWriteMap(map);

    if (gameId === "shogi") {
      const Storage = root.VaibhavStorage;
      if (Storage && typeof Storage.savePreferences === "function") {
        try {
          Storage.savePreferences("shogi", { pieceSet: next });
        } catch {
          // ignore
        }
      }
    }

    if (typeof document !== "undefined" && typeof CustomEvent === "function") {
      try {
        document.dispatchEvent(
          new CustomEvent("vaibhav:piece-theme-change", { detail: { gameId, themeId: next } })
        );
      } catch {
        // ignore
      }
    }
    return next;
  }

  function escapeXml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* -----------------------------------------------------------------------
     CHESS RENDERERS
     ----------------------------------------------------------------------- */
  function chessCburnettSvg(color, type) {
    const fill = color === "w" ? "#ffffff" : "#000000";
    const stroke = "#000000";
    const innerStroke = color === "w" ? "#000000" : "#ececec";
    const shapes = {
      P: `<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${fill}" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round"/>`,
      R: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path d="M11 14h23" fill="none" stroke="${innerStroke}"/></g>`,
      N: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/><circle cx="15" cy="15.5" r="0.8" fill="${innerStroke}" stroke="none"/></g>`,
      B: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="${innerStroke}"/></g>`,
      Q: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.5"/><circle cx="14" cy="9" r="2.5"/><circle cx="22.5" cy="8" r="2.5"/><circle cx="31" cy="9" r="2.5"/><circle cx="39" cy="12" r="2.5"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-13.5V25L7 14l2 12z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/></g>`,
      K: `<g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6M20 8h5" fill="none" stroke="${stroke}" stroke-width="1.8"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/><path d="M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0" fill="none" stroke="${innerStroke}"/></g>`,
    };
    return `<svg viewBox="0 0 45 45" aria-hidden="true">${shapes[type] || ""}</svg>`;
  }

  function chessLetterSvg(color, type) {
    const isW = color === "w";
    const bg = isW ? "#fffdf7" : "#1c1917";
    const stroke = isW ? "#1f1c18" : "#f5f1e8";
    const ring = isW ? "#b0a695" : "#44403c";
    const text = isW ? "#181512" : "#faf7f0";
    const letter = escapeXml((type || "P").toUpperCase());
    return `<svg viewBox="0 0 45 45" aria-hidden="true">
      <rect x="4.5" y="4.5" width="36" height="36" rx="7" fill="${bg}" stroke="${stroke}" stroke-width="2.4"/>
      <rect x="7.5" y="7.5" width="30" height="30" rx="5" fill="none" stroke="${ring}" stroke-width="1"/>
      <text x="22.5" y="30.5" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="24" font-weight="800" fill="${text}">${letter}</text>
    </svg>`;
  }

  function chessGeometricSvg(color, type) {
    const isW = color === "w";
    const fill = isW ? "#fffcf5" : "#1e1e20";
    const stroke = isW ? "#1a1a1c" : "#f4f1ea";
    const accent = isW ? "#d4c8b2" : "#404045";
    const shapes = {
      P: `<circle cx="22.5" cy="15.5" r="5.5"/><path d="M13 36c0-6.5 4.2-11 9.5-11s9.5 4.5 9.5 11z"/>`,
      R: `<rect x="11" y="10" width="23" height="7" rx="1.5"/><rect x="14.5" y="17" width="16" height="14"/><rect x="10" y="31" width="25" height="6" rx="1.5"/><path d="M17 10v3M22.5 10v3M28 10v3" stroke="${accent}" stroke-width="2.2"/>`,
      N: `<path d="M13 36l2-15 6-11h11l2 6-6 3 4 17z"/><circle cx="24" cy="15" r="1.5" fill="${accent}" stroke="none"/><rect x="11" y="33" width="23" height="5" rx="1.5"/>`,
      B: `<polygon points="22.5,7 33,22 22.5,33 12,22"/><rect x="12" y="32" width="21" height="5.5" rx="1.5"/><line x1="22.5" y1="15" x2="22.5" y2="23" stroke="${accent}" stroke-width="2.4"/><line x1="18.5" y1="19" x2="26.5" y2="19" stroke="${accent}" stroke-width="2.4"/>`,
      Q: `<polygon points="8,14 15,24 22.5,10 30,24 37,14 33,31 12,31"/><rect x="10.5" y="31" width="24" height="6" rx="1.5"/><circle cx="22.5" cy="9" r="2.4"/><circle cx="8" cy="13" r="2.1"/><circle cx="37" cy="13" r="2.1"/>`,
      K: `<rect x="20.7" y="5.5" width="3.6" height="10" rx="1"/><rect x="16.5" y="8.8" width="12" height="3.4" rx="1"/><path d="M11 31c0-8 5-15.5 11.5-15.5S34 23 34 31z"/><rect x="10" y="31" width="25" height="6.5" rx="1.5"/><line x1="14" y1="27" x2="31" y2="27" stroke="${accent}" stroke-width="2"/>`,
    };
    return `<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">${shapes[type] || ""}</g></svg>`;
  }

  function chessMeridaSvg(color, type) {
    const isW = color === "w";
    const fill = isW ? "#f8f4e8" : "#22201d";
    const stroke = "#111111";
    const detail = isW ? "#1a1815" : "#efe9d8";
    const shapes = {
      P: `<path d="M22.5 8.5c-2.6 0-4.6 2-4.6 4.5 0 1 .4 2 1 2.7-2.4 1.1-3.9 3.3-3.9 5.8 0 2.3 1.2 4.3 3 5.5-4.3 1.6-7.4 5.8-7.4 11.2v1.3h23.8v-1.3c0-5.4-3.1-9.6-7.4-11.2 1.8-1.2 3-3.2 3-5.5 0-2.5-1.5-4.7-3.9-5.8.6-.7 1-1.7 1-2.7 0-2.5-2-4.5-4.6-4.5z"/>`,
      R: `<path d="M10 39.5h25v-4.2l-2.6-2.5V16.8l3.1-3.2V8.2h-4.6v2.8h-4.2V8.2h-8.4v2.8h-4.2V8.2H9.5v5.4l3.1 3.2v16L10 35.3z"/><path d="M12.6 16.8h19.8M12.6 32.8h19.8" fill="none" stroke="${detail}" stroke-width="1.6"/>`,
      N: `<path d="M21 9.5c9.8.6 15.8 7.2 16 29.8H12.5c0-8.2 8.2-6.8 6.8-18.8-2.6 1.8-5.5 4.8-8.2 5.4-2.1.4-4-1.3-4.2-3.4-.2-2.2 1.2-3.8 2.8-5.5 1.8-1.9 3-4.7 4-7.5l2.2-2.2 2.2 2.2z"/><circle cx="15.5" cy="14.5" r="1.4" fill="${detail}" stroke="none"/><path d="M12 36h24.5" fill="none" stroke="${detail}" stroke-width="1.6"/>`,
      B: `<path d="M22.5 5.5c-1.8 0-3.2 1.4-3.2 3.1 0 .8.3 1.5.8 2-5.6 3.5-8.4 9.5-5.7 15.8l-1.8 3.6c-.4.9.1 2 1.1 2.2l1.8.4c-2.6 1.6-5.2 2.6-7.6 3.1l1.2 3.4c4.5-1.1 9-1.2 13.4-.1 4.4-1.1 8.9-1 13.4.1l1.2-3.4c-2.4-.5-5-1.5-7.6-3.1l1.8-.4c1-.2 1.5-1.3 1.1-2.2l-1.8-3.6c2.7-6.3-.1-12.3-5.7-15.8.5-.5.8-1.2.8-2 0-1.7-1.4-3.1-3.2-3.1z"/><path d="M22.5 16.5v6.5M19.2 19.8h6.6M15.8 28.5h13.4" fill="none" stroke="${detail}" stroke-width="1.9"/>`,
      Q: `<circle cx="6.8" cy="12" r="2.7"/><circle cx="14.5" cy="8.5" r="2.7"/><circle cx="22.5" cy="7" r="2.7"/><circle cx="30.5" cy="8.5" r="2.7"/><circle cx="38.2" cy="12" r="2.7"/><path d="M10.2 31.8l-2.6-17.2 7.5 10.6L15 11.4l5.4 13.1 2.1-14.6 2.1 14.6L30 11.4l-.1 13.8 7.5-10.6-2.6 17.2c-1.8 1.4-2.2 3.2-1.8 5.2-6.8 2.2-14.2 2.2-21 0 .4-2 0-3.8-1.8-5.2z"/><path d="M12.2 32.5c6.7-1.5 13.9-1.5 20.6 0" fill="none" stroke="${detail}" stroke-width="1.6"/>`,
      K: `<path d="M22.5 5v7.5M18.8 8.3h7.4" fill="none" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round"/><path d="M22.5 12.8c-2.5 0-4.2 2.5-3.2 5.8-5.4-4-12.3-1-12.3 5.2 0 4.5 2.8 7.5 5.6 9.2v5.4c6.6 2.6 13.2 2.6 19.8 0V33c2.8-1.7 5.6-4.7 5.6-9.2 0-6.2-6.9-9.2-12.3-5.2 1-3.3-.7-5.8-3.2-5.8z"/><path d="M12.6 32.6c6.6-2.2 13.2-2.2 19.8 0M12.6 36c6.6-2.2 13.2-2.2 19.8 0M22.5 18.6V31" fill="none" stroke="${detail}" stroke-width="1.6"/>`,
    };
    return `<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">${shapes[type] || ""}</g></svg>`;
  }

  function chessNeoSvg(color, type) {
    const isW = color === "w";
    const fill = isW ? "#ffffff" : "#2f2e2b";
    const shadow = isW ? "#d7d2c8" : "#181715";
    const stroke = isW ? "#3b3731" : "#11100e";
    const hi = isW ? "#3b3731" : "#dcd7cc";
    const shapes = {
      P: `<circle cx="22.5" cy="14" r="5.5"/><path d="M17.5 19.5h10l1.8 6c3.2 1.8 4.9 6.2 4.9 11.8H10.8c0-5.6 1.7-10 4.9-11.8z"/><path d="M12 35h21" stroke="${shadow}" stroke-width="2.4" fill="none"/>`,
      R: `<rect x="11" y="9" width="23" height="8" rx="2"/><rect x="14.5" y="17" width="16" height="14"/><path d="M10.5 31h24l1.5 6.5h-27z"/><path d="M17.5 9v4M22.5 9v4M27.5 9v4" stroke="${stroke}" stroke-width="2" fill="none"/><path d="M15.5 24h14" stroke="${hi}" stroke-width="1.5" fill="none" opacity="0.5"/>`,
      N: `<path d="M22.5 9c8.5.5 14 7.5 13.5 28.5H12.5c0-7.5 7-6.5 6.5-15.5-2.5 1.5-5.5 4.2-8.2 3.2-2.2-.8-2.6-3.7-1.2-5.7 2-3 4.5-4.8 5.4-8.2.5-2.1 2.2-2.8 4.5-2.3h3z"/><circle cx="15.8" cy="15.5" r="1.4" fill="${hi}" stroke="none"/>`,
      B: `<circle cx="22.5" cy="8.5" r="2.8"/><path d="M22.5 11.8c-6.5 3.6-8.8 11-5.5 18.2h11c3.3-7.2 1-14.6-5.5-18.2z"/><path d="M11 35c3.5-2 7.5-3 11.5-3s8 1 11.5 3l-1.5 3.2h-20z"/><path d="M22.5 17.5v7M19 21h7" stroke="${hi}" stroke-width="2" fill="none"/>`,
      Q: `<circle cx="7.5" cy="12.5" r="2.4"/><circle cx="15" cy="9.5" r="2.4"/><circle cx="22.5" cy="7.5" r="2.4"/><circle cx="30" cy="9.5" r="2.4"/><circle cx="37.5" cy="12.5" r="2.4"/><path d="M11 31.5l-2.8-16 8.3 9.5L15 11.5 22.5 24 30 11.5 28.5 25l8.3-9.5-2.8 16z"/><rect x="11" y="31.5" width="23" height="6" rx="2.5"/>`,
      K: `<path d="M22.5 5v7M19 8.5h7" fill="none" stroke="${stroke}" stroke-width="2.5"/><path d="M22.5 13c-6.5 0-12.5 5-12.5 12 0 4.5 2.4 7.5 4.5 8.8v4.2h16v-4.2c2.1-1.3 4.5-4.3 4.5-8.8 0-7-6-12-12.5-12z"/><path d="M14.5 32h16" stroke="${hi}" stroke-width="1.8" fill="none"/>`,
    };
    return `<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="${fill}" stroke="${stroke}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">${shapes[type] || ""}</g></svg>`;
  }

  function chessOutlineSvg(color, type) {
    const isW = color === "w";
    const stroke = isW ? "#1a1815" : "#0b0b0c";
    const bg = isW ? "rgba(255,253,245,0.88)" : "rgba(22,20,18,0.82)";
    const line = isW ? "#1a1815" : "#f5f1e6";
    const shapes = {
      P: `<circle cx="22.5" cy="14" r="5"/><path d="M13 37c0-7 4-13 9.5-13S32 30 32 37z"/>`,
      R: `<path d="M11 9h4v3h5V9h5v3h5V9h4v7l-3 3v12l3 3v4H11v-4l3-3V19l-3-3z"/>`,
      N: `<path d="M14 37l1.5-14 4-12 12-1 2.5 6-5.5 3 4.5 18z"/><circle cx="22" cy="15" r="1.4" fill="${line}" stroke="none"/>`,
      B: `<circle cx="22.5" cy="8.5" r="2.2"/><path d="M22.5 11.5c-7 4.2-8.8 11.5-5.5 19.5h11c3.3-8 1.5-15.3-5.5-19.5z"/><path d="M12 37l2-5h17l2 5z"/><path d="M22.5 18v7M19 21.5h7"/>`,
      Q: `<path d="M8 14l7 10 7.5-13 7.5 13 7-10-3 18H11z"/><rect x="11" y="32" width="23" height="5" rx="1"/><circle cx="22.5" cy="9" r="2"/><circle cx="8" cy="13" r="1.8"/><circle cx="37" cy="13" r="1.8"/>`,
      K: `<path d="M22.5 5.5v7M19 9h7"/><path d="M12 37v-6c-3-2-5-5.5-5-9.5 0-5.5 5-8.5 9.5-6.5 1.8.8 4 2.5 6 4 2-1.5 4.2-3.2 6-4 4.5-2 9.5 1 9.5 6.5 0 4-2 7.5-5 9.5v6z"/>`,
    };
    return `<svg viewBox="0 0 45 45" aria-hidden="true">
      <circle cx="22.5" cy="22.5" r="20" fill="${bg}" stroke="${stroke}" stroke-width="1.2" opacity="0.92"/>
      <g fill="none" stroke="${line}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round">${shapes[type] || ""}</g>
    </svg>`;
  }

  function renderChessPiece(color, type, themeId) {
    const t = isValidTheme("chess", themeId) ? themeId : getPieceTheme("chess");
    const c = color === "b" ? "b" : "w";
    const p = (type || "P").toUpperCase();
    if (t === "letter") return chessLetterSvg(c, p);
    if (t === "geometric") return chessGeometricSvg(c, p);
    if (t === "merida") return chessMeridaSvg(c, p);
    if (t === "neo") return chessNeoSvg(c, p);
    if (t === "outline") return chessOutlineSvg(c, p);
    return chessCburnettSvg(c, p);
  }

  /* -----------------------------------------------------------------------
     ARIMAA RENDERERS
     ----------------------------------------------------------------------- */
  const ARIMAA_ICONS = {
    E: `<path d="M8 9c-3 0-5 3-5 6.5S5 21 7.5 21c1 0 1.5-.5 1.5-1.5V12c0-1.5-.2-3-1-3zm16 0c-.8 0-1 1.5-1 3v7.5c0 1 .5 1.5 1.5 1.5C27 21 29 19 29 15.5S27 9 24 9z"/><path d="M10 10c0-3 2.5-5 6-5s6 2 6 5v7c0 2.5-1.5 4.5-3.5 5.2v4.3c0 1.6-1.2 2.5-2.5 2.5-1.5 0-2.5-1-2.5-2.5 0-.8.5-1.2 1.1-1.2s.9.4.9.9c0 .4.2.7.5.7s.5-.3.5-.8v-3.9C11.5 21.5 10 19.5 10 17v-7z"/>`,
    M: `<path d="M5 24v-7c0-2 1.2-3.5 2.5-3.5.8 0 1.5.5 2.2 1.5.9-2.8 2.3-4.5 4.3-4.5 1.5 0 2.5 1.2 3.2 2.8.8-1.5 2-2.3 3.3-2.3 2 0 3.2 1.5 3.7 3.8l1.6-3.8c.4-1 1.3-1.5 2.2-1.5 1.2 0 2 .9 2 2 0 1-.6 1.8-1.6 2.1l-1.9 5.9V24h-2.5v-4.5h-2.5V24H18v-4.5h-4.5V24H11v-4.5H7.5V24H5z"/>`,
    H: `<path d="M18 5l2 3.2c3.8 1.3 6 4.8 6 9.8v8H8v-3c0-3.5 2.5-5.5 5.2-6.8l1.3-.7-2.2-1.8c-1.8.8-3.8.5-4.8-.7-.6-.7-.4-1.8.4-2.4L13 7.5 14.5 5h3.5z"/>`,
    D: `<path d="M10.8 8.5C11.4 6 14 5 16.5 5.6c2 .5 3.3 2 3.8 4.4l.4 1 5 .3c1.6.1 2.5 1.2 2.5 2.7 0 2-1.4 3.5-3.6 3.6l-4.6.2c-.8 1.5-1.4 3.4-1.4 6.2 0 1-.4 1.8-1.2 1.8H8.6c-.7 0-1.1-.6-.9-1.4.4-1.5 1.2-2.6 2.3-3.4.9-2.2 1.2-4.8 1-8.2 0-1.7-.1-3.1-.2-4.3z"/><path d="M9.1 9.4C6.4 10.2 4.5 13 4.3 16.6c-.2 2.9 1 5 2.7 5.2 1.5.2 2.6-1.4 2.7-4.3.1-3-.1-5.8-.6-8.1z"/>`,
    C: `<path d="M7.5 4l2.7 3c.6-.2 1.2-.2 1.8 0L14.7 4l.6 4.5c.4.7.6 1.4.6 2.1 0 1.3-.6 2.4-1.6 3.1 1.7 2.4 2.6 5.6 2.7 9.3h3.4c1.6 0 2.6-1.2 2.7-3 .1-1.4-.4-2.5-1.4-3.3-.6-.5-.7-1.4-.1-2 .6-.6 1.5-.6 2.1 0 1.6 1.4 2.4 3.3 2.3 5.6-.2 3.3-2.3 5.5-5.5 5.5H17c0 .5-.2 1.2-.7 1.2H7.8c-.7 0-1.1-.6-1-1.4.3-4 .8-8 1.4-11.5C7 13.3 6.3 12 6.3 10.6c0-.8.2-1.5.6-2.1L7.5 4z"/>`,
    R: `<path d="M11.5 4c1.6 0 2.7 2.8 2.9 7.2.5-.1 1-.2 1.6-.2s1.1.1 1.6.2C17.8 6.8 18.9 4 20.5 4c1.5 0 2.5 2.3 2.5 5.6 0 2.2-.6 4-1.5 5 1.5 1.3 2.5 3.2 2.5 5.4 0 4-3.6 7-8 7s-8-3-8-7c0-2.2 1-4.1 2.5-5.4-.9-1-1.5-2.8-1.5-5C9 6.3 10 4 11.5 4z"/>`,
  };

  function renderArimaaPiece(type, color, themeId) {
    const t = isValidTheme("arimaa", themeId) ? themeId : getPieceTheme("arimaa");
    const p = (type || "R").toUpperCase();
    if (t === "letter") {
      return `<span class="arimaa-letter-glyph">${escapeXml(p)}</span>`;
    }
    const cls = t === "minimal" ? "arimaa-svg-minimal" : t === "bold" ? "arimaa-svg-bold" : "";
    return `<svg class="${cls}" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">${ARIMAA_ICONS[p] || ""}</svg>`;
  }

  /* -----------------------------------------------------------------------
     DRAUGHTS RENDERERS
     ----------------------------------------------------------------------- */
  function renderDraughtsPiece(color, isKing, themeId) {
    const t = isValidTheme("draughts", themeId) ? themeId : getPieceTheme("draughts");
    const isWhite = color === "w";

    if (t === "letter") {
      const bg = isWhite ? "#f8f4ea" : "#1c1f24";
      const fg = isWhite ? "#1c1917" : "#f8f4ea";
      const rim = isWhite ? "#475569" : "#94a3b8";
      const letter = isKing ? "K" : "M";
      const badgeColor = isKing ? "#f59e0b" : rim;
      return `<svg viewBox="0 0 45 45" aria-hidden="true">
        <circle cx="22.5" cy="23.5" r="17" fill="rgba(0,0,0,0.35)"/>
        <circle cx="22.5" cy="22.5" r="17" fill="${bg}" stroke="${badgeColor}" stroke-width="2.6"/>
        <text x="22.5" y="29.5" text-anchor="middle" font-family="ui-sans-serif, system-ui, sans-serif" font-size="21" font-weight="800" fill="${fg}">${letter}</text>
      </svg>`;
    }

    if (t === "flat") {
      const fill = isWhite ? "#f5f3ee" : "#222428";
      const rim = isWhite ? "#5a5650" : "#8b8f96";
      const crown = isKing
        ? `<path d="M14 27.5h17l1.8-9.2-5.2 3.8L22.5 14l-5.1 8.1-5.2-3.8L14 27.5z" fill="#eab308"/>`
        : `<circle cx="22.5" cy="22.5" r="8" fill="none" stroke="${rim}" stroke-width="1.6" opacity="0.5"/>`;
      return `<svg viewBox="0 0 45 45" aria-hidden="true">
        <circle cx="22.5" cy="22.5" r="17" fill="${fill}" stroke="${rim}" stroke-width="2"/>
        ${crown}
      </svg>`;
    }

    if (t === "wood") {
      const outer = isWhite ? "#e8cfa0" : "#4a2c18";
      const mid = isWhite ? "#d6b479" : "#3a2110";
      const rim = isWhite ? "#8a6232" : "#9c7246";
      const groove = isWhite ? "#b58b52" : "#221208";
      const crown = isKing
        ? `<path d="M13 28.5h19l2-10-5.8 4.2L22.5 14l-5.7 8.7L11 18.5l2 10z" fill="#fbbf24" stroke="#78350f" stroke-width="1.4" stroke-linejoin="round"/>`
        : "";
      return `<svg viewBox="0 0 45 45" aria-hidden="true">
        <circle cx="22.5" cy="23.5" r="17" fill="rgba(0,0,0,0.4)"/>
        <circle cx="22.5" cy="22.5" r="17" fill="${outer}" stroke="${rim}" stroke-width="1.8"/>
        <circle cx="22.5" cy="22.5" r="13" fill="${mid}" stroke="${groove}" stroke-width="1.4"/>
        <circle cx="22.5" cy="22.5" r="8.8" fill="${outer}" stroke="${groove}" stroke-width="1.1"/>
        ${crown}
      </svg>`;
    }

    if (t === "contrast") {
      const outer = isWhite ? "#fef3c7" : "#0f172a";
      const rim = isWhite ? "#b45309" : "#38bdf8";
      const inner = isWhite ? "#f59e0b" : "#0284c7";
      const crown = isKing
        ? `<polygon points="22.5,11 26,19 34,19 27.5,24 30,32 22.5,27 15,32 17.5,24 11,19 19,19" fill="${isWhite ? "#78350f" : "#fde047"}"/>`
        : `<circle cx="22.5" cy="22.5" r="6.5" fill="none" stroke="${inner}" stroke-width="2.4"/>`;
      return `<svg viewBox="0 0 45 45" aria-hidden="true">
        <circle cx="22.5" cy="22.5" r="17" fill="${outer}" stroke="${rim}" stroke-width="3.2"/>
        ${crown}
      </svg>`;
    }

    // classic
    const outer = isWhite ? "#f8fafc" : "#1e293b";
    const mid = isWhite ? "#e2e8f0" : "#334155";
    const rim = isWhite ? "#64748b" : "#94a3b8";
    const groove = isWhite ? "#cbd5e1" : "#0f172a";
    const crown = isKing
      ? `<path d="M13 28.5h19l2-10-5.8 4.2L22.5 14l-5.7 8.7L11 18.5l2 10z" fill="#fbbf24" stroke="#78350f" stroke-width="1.5" stroke-linejoin="round"/><rect x="13" y="29.5" width="19" height="2.6" rx="1.2" fill="#f59e0b" stroke="#78350f" stroke-width="1.2"/>`
      : "";
    return `<svg viewBox="0 0 45 45" aria-hidden="true">
      <circle cx="22.5" cy="23.5" r="17" fill="rgba(2,6,23,0.45)"/>
      <circle cx="22.5" cy="22.5" r="17" fill="${outer}" stroke="${rim}" stroke-width="1.8"/>
      <circle cx="22.5" cy="22.5" r="13.2" fill="${mid}" stroke="${groove}" stroke-width="1.4"/>
      <circle cx="22.5" cy="22.5" r="9.4" fill="${outer}" stroke="${groove}" stroke-width="1.2"/>
      ${crown}
    </svg>`;
  }

  /* -----------------------------------------------------------------------
     SHOGI LABELS & DIRECTIONAL ARROWS
     ----------------------------------------------------------------------- */
  const SHOGI_KANJI_1 = {
    K: "玉",
    R: "飛",
    B: "角",
    G: "金",
    S: "銀",
    N: "桂",
    L: "香",
    P: "歩",
    "+R": "竜",
    "+B": "馬",
    "+S": "全",
    "+N": "圭",
    "+L": "杏",
    "+P": "と",
  };
  const SHOGI_KANJI_2 = {
    K: "玉将",
    R: "飛車",
    B: "角行",
    G: "金将",
    S: "銀将",
    N: "桂馬",
    L: "香車",
    P: "歩兵",
    "+R": "龍王",
    "+B": "龍馬",
    "+S": "成銀",
    "+N": "成桂",
    "+L": "成香",
    "+P": "と金",
  };
  const SHOGI_SHORT = {
    K: "King",
    R: "Rook",
    B: "Bish",
    G: "Gold",
    S: "Silv",
    N: "Knig",
    L: "Lanc",
    P: "Pawn",
    "+R": "Drag",
    "+B": "Hors",
    "+S": "P.Sil",
    "+N": "P.Knt",
    "+L": "P.Lan",
    "+P": "Tokin",
  };
  // 8 compass directions clockwise from North: 0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW
  // Values > 100 represent sliding rays (e.g. 100 = slide N); 200/201 represent Knight leaps.
  const SHOGI_ARROWS = {
    K: [0, 1, 2, 3, 4, 5, 6, 7],
    R: [100, 102, 104, 106],
    B: [101, 103, 105, 107],
    G: [0, 1, 2, 4, 6, 7],
    S: [0, 1, 3, 5, 7],
    N: [200, 201],
    L: [100],
    P: [0],
    "+R": [100, 102, 104, 106, 1, 3, 5, 7],
    "+B": [101, 103, 105, 107, 0, 2, 4, 6],
    "+S": [0, 1, 2, 4, 6, 7],
    "+N": [0, 1, 2, 4, 6, 7],
    "+L": [0, 1, 2, 4, 6, 7],
    "+P": [0, 1, 2, 4, 6, 7],
  };

  function parseShogiPiece(piece) {
    if (!piece) return { type: "P", promoted: false, color: "b" };
    if (typeof piece === "string") {
      const promoted = piece.startsWith("+");
      const raw = promoted ? piece.slice(1) : piece;
      return {
        type: raw.toUpperCase(),
        promoted,
        color: raw === raw.toLowerCase() ? "w" : "b",
      };
    }
    return {
      type: (piece.type || "P").toUpperCase(),
      promoted: Boolean(piece.promoted),
      color: piece.color === "w" ? "w" : "b",
    };
  }

  function renderShogiLabel(piece, themeId) {
    const t = isValidTheme("shogi", themeId) ? themeId : getPieceTheme("shogi");
    const info = parseShogiPiece(piece);
    const key = info.promoted ? `+${info.type}` : info.type;
    const isKingGote = info.type === "K" && info.color === "w";

    if (t === "kanji") {
      return {
        main: isKingGote ? "王" : SHOGI_KANJI_1[key] || info.type,
        sub: key,
        isIntl: false,
      };
    }
    if (t === "kanji2") {
      return {
        main: isKingGote ? "王将" : SHOGI_KANJI_2[key] || info.type,
        sub: "",
        isIntl: false,
        twoChar: true,
      };
    }
    if (t === "letter") {
      return {
        main: key,
        sub: "",
        isIntl: true,
      };
    }
    if (t === "symbol") {
      return {
        main: key,
        sub: "",
        isIntl: true,
        arrows: SHOGI_ARROWS[key] || [0],
      };
    }
    // english (default)
    return {
      main: key,
      sub: SHOGI_SHORT[key] || "",
      isIntl: true,
    };
  }

  function renderShogiMoveDotsSvg(arrows) {
    const list = Array.isArray(arrows) ? arrows : [];
    const dirs = [
      [0, -1],
      [0.72, -0.72],
      [1, 0],
      [0.72, 0.72],
      [0, 1],
      [-0.72, 0.72],
      [-1, 0],
      [-0.72, -0.72],
    ];
    let body = `<circle cx="16" cy="16" r="2.2" fill="currentColor" opacity="0.28"/>`;
    for (const code of list) {
      if (code === 200) {
        body += `<path d="M16 14 L10.5 6.5 M10.5 6.5 L12.8 6.8 M10.5 6.5 L10.2 8.8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>`;
      } else if (code === 201) {
        body += `<path d="M16 14 L21.5 6.5 M21.5 6.5 L19.2 6.8 M21.5 6.5 L21.8 8.8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>`;
      } else if (code >= 100) {
        const [dx, dy] = dirs[code - 100];
        const x2 = 16 + dx * 12;
        const y2 = 16 + dy * 12;
        body += `<line x1="16" y1="16" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>`;
        body += `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="2" fill="currentColor"/>`;
      } else {
        const [dx, dy] = dirs[code];
        const x = 16 + dx * 10.5;
        const y = 16 + dy * 10.5;
        body += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" fill="currentColor"/>`;
      }
    }
    return `<svg class="koma-arrows-svg" viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;
  }

  /* -----------------------------------------------------------------------
     TIC-TAC-TOE RENDERERS
     ----------------------------------------------------------------------- */
  function renderTicTacToeMark(mark, themeId) {
    const t = isValidTheme("tic-tac-toe", themeId) ? themeId : getPieceTheme("tic-tac-toe");
    if (mark !== "X" && mark !== "O") return "";

    if (t === "letter") {
      return `<span class="ttt-letter-glyph">${mark}</span>`;
    }
    if (t === "brush") {
      return mark === "X"
        ? `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M13 15c11 10 25 23 39 36" stroke="currentColor" stroke-width="9" stroke-linecap="round"/><path d="M51 13c-12 12-26 24-38 38" stroke="currentColor" stroke-width="8.2" stroke-linecap="round" opacity="0.92"/></svg>`
        : `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M33 11c-14 0-23 9-22 22 1 13 10 21 23 20 13-1 21-10 20-23-1-12-9-19-21-19z" stroke="currentColor" stroke-width="8.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }
    if (t === "neon") {
      return mark === "X"
        ? `<svg class="ttt-neon-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M15 15L49 49M49 15L15 49" stroke="currentColor" stroke-width="7.5" stroke-linecap="round"/></svg>`
        : `<svg class="ttt-neon-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="19" stroke="currentColor" stroke-width="7.5"/></svg>`;
    }
    if (t === "minimal") {
      return mark === "X"
        ? `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M18 18L46 46M46 18L18 46" stroke="currentColor" stroke-width="4" stroke-linecap="square"/></svg>`
        : `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="17" stroke="currentColor" stroke-width="4"/></svg>`;
    }
    // classic
    return mark === "X"
      ? `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M16 16L48 48M48 16L16 48" stroke="currentColor" stroke-width="8.5" stroke-linecap="round"/></svg>`
      : `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><circle cx="32" cy="32" r="18" stroke="currentColor" stroke-width="8.5"/></svg>`;
  }

  /* -----------------------------------------------------------------------
     COMPACT PREVIEWS FOR APPEARANCE POPOVER
     ----------------------------------------------------------------------- */
  function getPreviewHtml(gameId, themeId) {
    switch (gameId) {
      case "chess":
        return renderChessPiece("w", "N", themeId);
      case "arimaa":
        if (themeId === "letter") {
          return `<span class="pv-disc pv-gold">E</span>`;
        }
        return `<span class="pv-disc pv-gold${themeId === "wooden" ? " pv-wood" : themeId === "minimal" ? " pv-minimal" : themeId === "bold" ? " pv-bold" : ""}">${renderArimaaPiece("E", "g", themeId)}</span>`;
      case "draughts":
        return renderDraughtsPiece("w", true, themeId);
      case "shogi": {
        const lbl = renderShogiLabel({ type: "R", promoted: false, color: "b" }, themeId);
        return `<span class="pv-koma${lbl.isIntl ? " intl" : ""}${themeId === "letter" ? " flat" : ""}">${escapeXml(lbl.main)}</span>`;
      }
      case "othello":
        return `<span class="pv-othello pv-othello-${escapeXml(themeId)}">${themeId === "letter" ? "B" : ""}</span>`;
      case "connect-four":
        return `<span class="pv-c4 pv-c4-${escapeXml(themeId)}">${themeId === "letter" ? "R" : themeId === "pattern" ? "★" : ""}</span>`;
      case "go":
        return `<span class="pv-go pv-go-${escapeXml(themeId)}">${themeId === "letter" ? "B" : ""}</span>`;
      case "tic-tac-toe":
        return `<span class="pv-ttt pv-ttt-${escapeXml(themeId)}">${renderTicTacToeMark("X", themeId)}</span>`;
      default:
        return "";
    }
  }

  if (typeof root !== "undefined" && typeof root.addEventListener === "function") {
    root.addEventListener("storage", (e) => {
      if (!e.key || e.key === STORAGE_KEY) {
        if (typeof document !== "undefined" && typeof CustomEvent === "function") {
          for (const gameId of Object.keys(SETS)) {
            try {
              document.dispatchEvent(
                new CustomEvent("vaibhav:piece-theme-change", {
                  detail: { gameId, themeId: getPieceTheme(gameId) },
                })
              );
            } catch {
              // ignore
            }
          }
        }
      }
    });
  }

  const api = {
    STORAGE_KEY,
    SETS,
    DEFAULTS,
    GAME_LABELS,
    getSets,
    getPieceTheme,
    setPieceTheme,
    isValidTheme,
    renderChessPiece,
    renderArimaaPiece,
    renderDraughtsPiece,
    renderShogiLabel,
    renderShogiMoveDotsSvg,
    renderTicTacToeMark,
    getPreviewHtml,
  };

  root.VaibhavPieces = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
