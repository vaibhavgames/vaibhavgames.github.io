"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

function createMockAudioContext() {
  const events = [];
  const makeParam = () => ({
    value: 0,
    setValueAtTime(v, t) {
      events.push({ op: "setValueAtTime", v, t });
    },
    exponentialRampToValueAtTime(v, t) {
      events.push({ op: "expRamp", v, t });
    },
    linearRampToValueAtTime(v, t) {
      events.push({ op: "linRamp", v, t });
    },
  });
  const makeNode = (kind) => ({
    kind,
    type: "",
    buffer: null,
    frequency: makeParam(),
    Q: makeParam(),
    gain: makeParam(),
    connect() {
      events.push({ op: "connect", kind });
    },
    start(t) {
      events.push({ op: "start", kind, t });
    },
    stop(t) {
      events.push({ op: "stop", kind, t });
    },
  });
  class MockAudioContext {
    constructor() {
      this.state = "suspended";
      this.currentTime = 1.0;
      this.sampleRate = 44100;
      this.destination = { kind: "dest" };
    }
    resume() {
      this.state = "running";
      events.push({ op: "resume" });
      return Promise.resolve();
    }
    createOscillator() {
      return makeNode("osc");
    }
    createGain() {
      return makeNode("gain");
    }
    createBiquadFilter() {
      return makeNode("filter");
    }
    createBuffer(channels, length, rate) {
      const data = new Float32Array(length);
      return {
        channels,
        length,
        sampleRate: rate,
        getChannelData() {
          return data;
        },
      };
    }
    createBufferSource() {
      return makeNode("noise");
    }
  }
  return { MockAudioContext, events };
}

function setupGlobals(opts = {}) {
  const storage = createMemoryStorage();
  globalThis.localStorage = storage;
  if (opts.audio === false) {
    delete globalThis.AudioContext;
    delete globalThis.webkitAudioContext;
  } else if (opts.audio) {
    globalThis.AudioContext = opts.audio;
  }
  // Clear cached modules for clean state
  for (const mod of ["../storage.js", "../sounds.js", "../pieces.js", "../theme.js"]) {
    try {
      delete require.cache[require.resolve(mod)];
    } catch {
      // ignore not-yet-existing modules
    }
  }
  const Storage = require("../storage.js");
  globalThis.VaibhavStorage = Storage;
  return { storage, Storage };
}

test("VaibhavSounds exposes 3 packs, validates pack selection, and persists", () => {
  setupGlobals({ audio: false });
  const Sounds = require("../sounds.js");

  assert.deepEqual(
    Sounds.PACKS.map((p) => p.id),
    ["standard", "wood", "minimal"]
  );
  assert.equal(Sounds.getPack(), "standard");
  assert.equal(Sounds.setPack("wood"), "wood");
  assert.equal(Sounds.getPack(), "wood");
  assert.equal(globalThis.localStorage.getItem(Sounds.STORAGE_KEY), "wood");
  assert.equal(Sounds.setPack("bogus-pack"), "standard");
  assert.equal(Sounds.getPack(), "standard");

  // Missing AudioContext fails gracefully
  assert.equal(Sounds.play("move"), false);
});

test("VaibhavSounds respects global mute, supports force preview, and synthesizes all events", () => {
  const { MockAudioContext, events } = createMockAudioContext();
  const { Storage } = setupGlobals({ audio: MockAudioContext });
  const Sounds = require("../sounds.js");

  Storage.setSoundEnabled(false);
  assert.equal(Sounds.isEnabled(), false);
  assert.equal(Sounds.play("move"), false);
  assert.equal(events.length, 0);

  // Force preview plays even when muted
  assert.equal(Sounds.play("move", { force: true }), true);
  assert.ok(events.some((e) => e.op === "start"));

  Storage.setSoundEnabled(true);
  const allEvents = [
    "move",
    "capture",
    "castle",
    "check",
    "promote",
    "drop",
    "flip",
    "step",
    "trap",
    "pass",
    "select",
    "illegal",
    "win",
    "loss",
    "draw",
    "resign",
  ];
  for (const pack of ["standard", "wood", "minimal"]) {
    Sounds.setPack(pack);
    for (const ev of allEvents) {
      const before = events.length;
      const ok = Sounds.play(ev, ev === "flip" ? { flips: 5 } : undefined);
      assert.equal(ok, true, `Expected ${pack}/${ev} to synthesize`);
      assert.ok(events.length > before, `Expected nodes created for ${pack}/${ev}`);
    }
  }
});

test("VaibhavPieces defines >=5 themes including letter for all 8 games and defaults", () => {
  setupGlobals({ audio: false });
  const Pieces = require("../pieces.js");
  const expectedGames = [
    "chess",
    "arimaa",
    "draughts",
    "shogi",
    "othello",
    "connect-four",
    "go",
    "tic-tac-toe",
  ];

  for (const gameId of expectedGames) {
    const sets = Pieces.getSets(gameId);
    assert.ok(Array.isArray(sets) && sets.length >= 5, `${gameId} should have >=5 sets`);
    assert.ok(sets.some((s) => s.id === "letter"), `${gameId} should include letter set`);
  }

  assert.equal(Pieces.getPieceTheme("chess"), "cburnett");
  assert.equal(Pieces.getPieceTheme("shogi"), "english");
  assert.equal(Pieces.getPieceTheme("arimaa"), "classic");
  assert.equal(Pieces.getPieceTheme("draughts"), "classic");
  assert.equal(Pieces.getPieceTheme("othello"), "classic");
  assert.equal(Pieces.getPieceTheme("connect-four"), "classic");
  assert.equal(Pieces.getPieceTheme("go"), "classic");
  assert.equal(Pieces.getPieceTheme("tic-tac-toe"), "classic");

  assert.equal(Pieces.setPieceTheme("chess", "invalid-theme"), "cburnett");
  assert.equal(Pieces.setPieceTheme("chess", "letter"), "letter");
  assert.equal(Pieces.getPieceTheme("chess"), "letter");
  assert.equal(JSON.parse(globalThis.localStorage.getItem(Pieces.STORAGE_KEY)).chess, "letter");
});

test("VaibhavPieces migrates Shogi kanji once and mirrors exact 5-value IDs", () => {
  const { Storage } = setupGlobals({ audio: false });
  Storage.savePreferences("shogi", { pieceSet: "kanji" });
  const Pieces = require("../pieces.js");

  // One-time migration preserves existing user's kanji preference
  assert.equal(Pieces.getPieceTheme("shogi"), "kanji");

  // Setting kanji2 mirrors to Storage and persists in piece_themes
  assert.equal(Pieces.setPieceTheme("shogi", "kanji2"), "kanji2");
  assert.equal(Pieces.getPieceTheme("shogi"), "kanji2");
  assert.equal(Storage.getPreferences("shogi").pieceSet, "kanji2");

  // Setting letter and symbol also mirror cleanly
  assert.equal(Pieces.setPieceTheme("shogi", "symbol"), "symbol");
  assert.equal(Storage.getPreferences("shogi").pieceSet, "symbol");
});

test("VaibhavPieces renders valid output and letter labels for every theme and game", () => {
  setupGlobals({ audio: false });
  const Pieces = require("../pieces.js");

  for (const s of Pieces.getSets("chess")) {
    const out = Pieces.renderChessPiece("w", "K", s.id);
    assert.ok(out.length > 20, `chess/${s.id} should render`);
    if (s.id === "letter") assert.match(out, />K</);
    assert.ok(Pieces.getPreviewHtml("chess", s.id).length > 10);
  }

  for (const s of Pieces.getSets("arimaa")) {
    const out = Pieces.renderArimaaPiece("E", "g", s.id);
    assert.ok(out.length > 10, `arimaa/${s.id} should render`);
    if (s.id === "letter") assert.match(out, />E</);
    assert.ok(Pieces.getPreviewHtml("arimaa", s.id).length > 10);
  }

  for (const s of Pieces.getSets("draughts")) {
    const man = Pieces.renderDraughtsPiece("w", false, s.id);
    const king = Pieces.renderDraughtsPiece("b", true, s.id);
    assert.ok(man.length > 20 && king.length > 20, `draughts/${s.id} should render`);
    if (s.id === "letter") {
      assert.match(man, />M</);
      assert.match(king, />K</);
    }
    assert.ok(Pieces.getPreviewHtml("draughts", s.id).length > 10);
  }

  for (const s of Pieces.getSets("shogi")) {
    const lbl = Pieces.renderShogiLabel({ type: "R", promoted: false, color: "b" }, s.id);
    assert.ok(lbl && typeof lbl.main === "string" && lbl.main.length > 0, `shogi/${s.id} main label`);
    if (s.id === "letter") assert.equal(lbl.main, "R");
    if (s.id === "kanji2") assert.equal(lbl.main, "飛車");
    if (s.id === "symbol") assert.ok(Array.isArray(lbl.arrows) && lbl.arrows.length > 0);
    assert.ok(Pieces.getPreviewHtml("shogi", s.id).length > 10);
  }

  for (const s of Pieces.getSets("tic-tac-toe")) {
    const xOut = Pieces.renderTicTacToeMark("X", s.id);
    const oOut = Pieces.renderTicTacToeMark("O", s.id);
    assert.ok(xOut.length > 10 && oOut.length > 10, `ttt/${s.id} should render`);
    if (s.id === "letter") {
      assert.match(xOut, />X</);
      assert.match(oOut, />O</);
    }
    assert.ok(Pieces.getPreviewHtml("tic-tac-toe", s.id).length > 10);
  }

  for (const gameId of ["othello", "connect-four", "go"]) {
    for (const s of Pieces.getSets(gameId)) {
      assert.ok(Pieces.getPreviewHtml(gameId, s.id).length > 10, `${gameId}/${s.id} preview`);
    }
  }
});

test("VaibhavTheme exposes 10 board themes and site.css defines tokens for all 8 games", () => {
  const expectedIds = [
    "brown",
    "green",
    "blue",
    "purple",
    "slate",
    "wood",
    "maple",
    "ocean",
    "newspaper",
    "obsidian",
  ];
  const themeSrc = fs.readFileSync(path.join(__dirname, "..", "theme.js"), "utf8");
  for (const id of expectedIds) {
    assert.match(themeSrc, new RegExp(`id:\\s*["']${id}["']`), `theme.js should include ${id}`);
  }

  const cssSrc = fs.readFileSync(path.join(__dirname, "..", "site.css"), "utf8");
  for (const id of expectedIds) {
    assert.match(cssSrc, new RegExp(`html\\[data-board-theme="${id}"\\]`), `site.css should style ${id}`);
  }
  for (const tok of ["--othello-cell", "--c4-frame-top", "--shogi-board-top", "--go-board-top", "--ttt-cell"]) {
    assert.ok(cssSrc.includes(tok), `site.css should define ${tok}`);
  }

  const swSrc = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  assert.match(swSrc, /const CACHE_NAME = ['"]vaibhav-games-v22['"]/);
  assert.match(swSrc, /['"]sounds\.js['"]/);
  assert.match(swSrc, /['"]pieces\.js['"]/);
});

test("Review fix: TTT UI marks stay readable on dark UI, mini Go letters styled, obsidian contrast fixed, history-ui live refresh & Shogi kanji2 mini layout", () => {
  const tttCss = fs.readFileSync(path.join(__dirname, "..", "tic-tac-toe", "styles.css"), "utf8");
  assert.match(tttCss, /\.mark-x\s*\{[^}]*var\(--x-color\)/, ".mark-x should use --x-color");
  assert.match(tttCss, /\.mark-o\s*\{[^}]*var\(--o-color\)/, ".mark-o should use --o-color");

  const siteCss = fs.readFileSync(path.join(__dirname, "..", "site.css"), "utf8");
  assert.match(siteCss, /\.mini-go-stone\s*\{[^}]*display:\s*grid/, ".mini-go-stone should center letters");
  assert.match(siteCss, /\.mini-go-stone\.b\s*\{[^}]*color:/, ".mini-go-stone.b should set contrasting ink");
  assert.match(siteCss, /\.mini-go-stone\.w\s*\{[^}]*color:/, ".mini-go-stone.w should set contrasting ink");
  assert.match(siteCss, /html\[data-board-theme="obsidian"\]\s+\.mini-shogi-sq/, "obsidian mini-shogi-sq needs light ink");
  assert.match(siteCss, /\.mini-shogi-sq\.two-char/, "mini-shogi-sq should support vertical two-char kanji2");

  // Check obsidian grid lines are actually distinguishable from obsidian board background.
  const obsBlock = siteCss.match(/html\[data-board-theme="obsidian"\]\s*\{([^}]+)\}/);
  assert.ok(obsBlock, "obsidian block should exist");
  assert.doesNotMatch(obsBlock[1], /--go-grid:\s*#181b1f/, "obsidian go grid should not be darker-on-dark");
  assert.doesNotMatch(obsBlock[1], /--board-trap-dark:\s*#4a2a2d/, "obsidian dark trap should be visibly distinct");

  const historySrc = fs.readFileSync(path.join(__dirname, "..", "history-ui.js"), "utf8");
  assert.match(historySrc, /vaibhav:piece-theme-change/, "history-ui should react to piece theme changes");
  assert.match(historySrc, /two-char/, "history-ui should add two-char class for Shogi kanji2");
});
