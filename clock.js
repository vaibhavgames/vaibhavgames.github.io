(function (root) {
  "use strict";

  const TIME_CONTROLS = {
    off: { id: "off", label: "Off", initialMs: 0, incrementMs: 0 },
    "3+2": { id: "3+2", label: "3+2", initialMs: 180000, incrementMs: 2000 },
    "5+0": { id: "5+0", label: "5+0", initialMs: 300000, incrementMs: 0 },
    "10+5": { id: "10+5", label: "10+5", initialMs: 600000, incrementMs: 5000 },
  };

  function normalizeTimeControl(value) {
    const key = String(value ?? "off").toLowerCase();
    return Object.prototype.hasOwnProperty.call(TIME_CONTROLS, key) ? key : "off";
  }

  function getTimeControlConfig(value) {
    return TIME_CONTROLS[normalizeTimeControl(value)];
  }

  function formatClockMs(ms) {
    const clamped = Math.max(0, Number.isFinite(ms) ? ms : 0);
    if (clamped > 0 && clamped < 10000) {
      const totalTenths = Math.max(1, Math.floor(clamped / 100));
      const secs = Math.floor(totalTenths / 10);
      const tenths = totalTenths % 10;
      return `0:${String(secs).padStart(2, "0")}.${tenths}`;
    }
    const totalSecs = Math.ceil(clamped / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function createMatchClock(options = {}) {
    const sides = Array.isArray(options.sides) && options.sides.length === 2 ? options.sides : ["w", "b"];
    const nowFn = typeof options.now === "function" ? options.now : () => Date.now();
    const onTick = typeof options.onTick === "function" ? options.onTick : () => {};
    const onFlag = typeof options.onFlag === "function" ? options.onFlag : () => {};

    let preset = getTimeControlConfig(options.presetId);
    let remaining = {
      [sides[0]]: preset.initialMs,
      [sides[1]]: preset.initialMs,
    };
    let activeSide = null;
    let running = false;
    let paused = false;
    let lastStamp = null;
    let intervalId = null;

    function clearTicker() {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    }

    function ensureTicker() {
      if (intervalId !== null || !running || paused || preset.id === "off") return;
      intervalId = setInterval(() => {
        if (flush()) {
          onTick(getSnapshot());
        }
      }, 100);
    }

    function flush() {
      if (!running || paused || !activeSide || lastStamp === null || preset.id === "off") {
        return true;
      }
      const now = nowFn();
      const elapsed = Math.max(0, now - lastStamp);
      lastStamp = now;
      remaining[activeSide] = Math.max(0, remaining[activeSide] - elapsed);
      if (remaining[activeSide] <= 0) {
        const flaggedSide = activeSide;
        clearTicker();
        running = false;
        paused = false;
        lastStamp = null;
        onTick(getSnapshot());
        onFlag(flaggedSide);
        return false;
      }
      return true;
    }

    function isEnabled() {
      return preset.id !== "off";
    }

    function setPreset(presetId) {
      clearTicker();
      preset = getTimeControlConfig(presetId);
      remaining = {
        [sides[0]]: preset.initialMs,
        [sides[1]]: preset.initialMs,
      };
      activeSide = null;
      running = false;
      paused = false;
      lastStamp = null;
      onTick(getSnapshot());
    }

    function restore(saved) {
      clearTicker();
      const id = normalizeTimeControl(saved && saved.timeControl);
      preset = getTimeControlConfig(id);
      const r = (saved && saved.remaining) || {};
      remaining = {
        [sides[0]]: Number.isFinite(r[sides[0]]) && r[sides[0]] >= 0 ? r[sides[0]] : preset.initialMs,
        [sides[1]]: Number.isFinite(r[sides[1]]) && r[sides[1]] >= 0 ? r[sides[1]] : preset.initialMs,
      };
      activeSide = null;
      running = false;
      paused = false;
      lastStamp = null;
      onTick(getSnapshot());
    }

    function onMoveComplete(moverSide, nextSide, hasStarted = true) {
      if (!isEnabled()) return true;
      const wasRunning = running;
      if (wasRunning && !flush()) {
        return false;
      }
      if (wasRunning && preset.incrementMs > 0 && moverSide) {
        remaining[moverSide] += preset.incrementMs;
      }
      activeSide = nextSide;
      running = Boolean(hasStarted);
      lastStamp = running ? nowFn() : null;
      if (running && !paused) {
        ensureTicker();
      } else {
        clearTicker();
      }
      onTick(getSnapshot());
      return true;
    }

    function resumeTurn(side) {
      if (!isEnabled()) return;
      if ((remaining[side] ?? preset.initialMs) <= 0) {
        clearTicker();
        activeSide = side;
        running = false;
        paused = false;
        lastStamp = null;
        onTick(getSnapshot());
        onFlag(side);
        return;
      }
      activeSide = side;
      running = true;
      lastStamp = nowFn();
      if (!paused) {
        ensureTicker();
      }
      onTick(getSnapshot());
    }

    function setPaused(nextPaused) {
      const wantPaused = Boolean(nextPaused);
      if (wantPaused === paused) return;
      if (wantPaused) {
        flush();
        paused = true;
        clearTicker();
      } else {
        paused = false;
        if (running && isEnabled()) {
          lastStamp = nowFn();
          ensureTicker();
        }
      }
      onTick(getSnapshot());
    }

    function stop() {
      clearTicker();
      running = false;
      paused = false;
      activeSide = null;
      lastStamp = null;
      onTick(getSnapshot());
    }

    function getRemaining(side) {
      if (!isEnabled()) return 0;
      let val = remaining[side] ?? preset.initialMs;
      if (running && !paused && activeSide === side && lastStamp !== null) {
        val = Math.max(0, val - Math.max(0, nowFn() - lastStamp));
      }
      return val;
    }

    function getSnapshot() {
      return {
        enabled: isEnabled(),
        timeControl: preset.id,
        activeSide,
        running,
        paused,
        remaining: {
          [sides[0]]: getRemaining(sides[0]),
          [sides[1]]: getRemaining(sides[1]),
        },
      };
    }

    function serialize() {
      return {
        timeControl: preset.id,
        remaining: {
          [sides[0]]: getRemaining(sides[0]),
          [sides[1]]: getRemaining(sides[1]),
        },
      };
    }

    return {
      isEnabled,
      setPreset,
      restore,
      onMoveComplete,
      resumeTurn,
      setPaused,
      stop,
      flush,
      getRemaining,
      getSnapshot,
      serialize,
      destroy: clearTicker,
    };
  }

  const api = {
    TIME_CONTROLS,
    normalizeTimeControl,
    getTimeControlConfig,
    formatClockMs,
    createMatchClock,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.VaibhavClock = api;
})(typeof window !== "undefined" ? window : globalThis);
