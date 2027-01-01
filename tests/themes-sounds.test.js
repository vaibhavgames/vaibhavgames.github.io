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
