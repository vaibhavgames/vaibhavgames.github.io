(function (root) {
  "use strict";

  const STORAGE_KEY = "vaibhav_games_sound_pack_v1";
  const PACKS = [
    { id: "standard", label: "Standard" },
    { id: "wood", label: "Wood" },
    { id: "minimal", label: "Minimal" },
  ];
  const PACK_IDS = PACKS.map((p) => p.id);

  let audioCtx = null;
  let noiseBuffer = null;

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
      // Ignore storage errors (private mode, quota, etc.)
    }
  }

  function getPack() {
    const saved = safeGet(STORAGE_KEY);
    return PACK_IDS.includes(saved) ? saved : "standard";
  }

  function setPack(packId) {
    const pack = PACK_IDS.includes(packId) ? packId : "standard";
    safeSet(STORAGE_KEY, pack);
    if (typeof document !== "undefined" && typeof CustomEvent === "function") {
      try {
        document.dispatchEvent(new CustomEvent("vaibhav:sound-pack-change", { detail: { pack } }));
      } catch {
        // ignore event dispatch errors
      }
    }
    return pack;
  }

  function isEnabled() {
    const Storage = root.VaibhavStorage;
    if (Storage && typeof Storage.isSoundEnabled === "function") {
      try {
        return Storage.isSoundEnabled() !== false;
      } catch {
        return true;
      }
    }
    return true;
  }

  function getAudioCtor() {
    return root.AudioContext || root.webkitAudioContext || null;
  }

  function unlock() {
    const AudioCtor = getAudioCtor();
    if (!AudioCtor) return null;
    try {
      if (!audioCtx) {
        audioCtx = new AudioCtor();
      }
      if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        const res = audioCtx.resume();
        if (res && typeof res.catch === "function") res.catch(() => {});
      }
      return audioCtx;
    } catch {
      return null;
    }
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
      return noiseBuffer;
    }
    const durationSec = 0.12;
    const length = Math.max(1, Math.floor((ctx.sampleRate || 44100) * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate || 44100);
    const data = buffer.getChannelData(0);
    // Deterministic subtle PRNG keeps click texture consistent across renders.
    let seed = 0x13579bdf;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const env = Math.exp(-i / (length * 0.28));
      data[i] = white * env;
    }
    noiseBuffer = buffer;
    return buffer;
  }

  function triggerNoise(ctx, start, dur, freq, q, volume, filterType = "bandpass") {
    if (typeof ctx.createBufferSource !== "function" || typeof ctx.createBuffer !== "function") return;
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    if (filter.Q) filter.Q.setValueAtTime(q, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, volume), start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(start);
    src.stop(start + dur + 0.01);
  }

  function triggerTone(ctx, start, dur, f0, f1, type, volume) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.006, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.015);
  }

  function packProfile(pack) {
    if (pack === "wood") {
      return { clickFreq: 980, capFreq: 760, bodyF0: 155, bodyF1: 68, vol: 1.1, toneVol: 0.09, minimal: false };
    }
    if (pack === "minimal") {
      return { clickFreq: 2100, capFreq: 1450, bodyF0: 320, bodyF1: 180, vol: 0.45, toneVol: 0.05, minimal: true };
    }
    // Standard: crisp Lichess-like wood-plastic tactile tap
    return { clickFreq: 1650, capFreq: 1180, bodyF0: 210, bodyF1: 86, vol: 0.92, toneVol: 0.08, minimal: false };
  }

  function playWoodTap(ctx, t, p, strong = false) {
    if (p.minimal) {
      triggerTone(ctx, t, strong ? 0.055 : 0.038, strong ? 280 : 380, strong ? 150 : 240, "sine", strong ? 0.065 : 0.042);
      triggerNoise(ctx, t, 0.022, strong ? p.capFreq : p.clickFreq, 2.2, strong ? 0.055 : 0.03, "bandpass");
      return;
    }
    triggerNoise(
      ctx,
      t,
      strong ? 0.052 : 0.036,
      strong ? p.capFreq : p.clickFreq,
      strong ? 1.5 : 1.9,
      (strong ? 0.16 : 0.11) * p.vol,
      "bandpass"
    );
    triggerTone(
      ctx,
      t,
      strong ? 0.09 : 0.062,
      strong ? p.bodyF0 * 1.12 : p.bodyF0,
      strong ? p.bodyF1 * 0.88 : p.bodyF1,
      strong ? "triangle" : "sine",
      (strong ? 0.13 : 0.085) * p.vol
    );
  }

  function play(eventName, opts) {
    const options = opts && typeof opts === "object" ? opts : {};
    if (!options.force && !isEnabled()) return false;
    const ctx = unlock();
    if (!ctx) return false;

    const pack = PACK_IDS.includes(options.pack) ? options.pack : getPack();
    const p = packProfile(pack);
    const t0 = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;

    try {
      switch (eventName) {
        case "move":
        case "step":
          playWoodTap(ctx, t0, p, false);
          break;
        case "capture":
          playWoodTap(ctx, t0, p, true);
          if (!p.minimal) {
            triggerNoise(ctx, t0 + 0.018, 0.04, p.capFreq * 0.72, 1.2, 0.085 * p.vol, "lowpass");
          }
          break;
        case "castle":
          playWoodTap(ctx, t0, p, false);
          playWoodTap(ctx, t0 + 0.085, p, false);
          break;
        case "check":
          playWoodTap(ctx, t0, p, true);
          triggerTone(ctx, t0 + 0.01, 0.14, p.minimal ? 560 : 660, p.minimal ? 520 : 610, "triangle", p.toneVol * 0.9);
          triggerTone(ctx, t0 + 0.075, 0.18, p.minimal ? 740 : 880, p.minimal ? 690 : 820, "sine", p.toneVol * 0.72);
          break;
        case "promote":
          playWoodTap(ctx, t0, p, false);
          triggerTone(ctx, t0 + 0.03, 0.12, 493.88, 523.25, "sine", p.toneVol * 0.9);
          triggerTone(ctx, t0 + 0.1, 0.2, 659.25, 659.25, "sine", p.toneVol * 0.85);
          break;
        case "drop":
          // Solid downward clack (Shogi koma / Connect Four disc)
          triggerNoise(ctx, t0, 0.045, p.capFreq * 1.1, 2.0, 0.13 * p.vol, "bandpass");
          triggerTone(ctx, t0, 0.085, p.bodyF0 * 1.35, p.bodyF1 * 0.85, "triangle", 0.11 * p.vol);
          break;
        case "flip": {
          const flips = Math.max(0, Math.min(8, Number(options.flips) || 0));
          playWoodTap(ctx, t0, p, flips >= 4);
          const clicks = Math.min(3, Math.floor(flips / 2));
          for (let i = 1; i <= clicks; i++) {
            const dt = i * 0.038;
            triggerTone(ctx, t0 + dt, 0.035, 360 + i * 75, 220 + i * 45, "sine", p.toneVol * 0.45);
          }
          break;
        }
        case "trap":
          triggerNoise(ctx, t0, 0.07, 480, 1.1, 0.14 * p.vol, "lowpass");
          triggerTone(ctx, t0, 0.15, 220, 72, "triangle", 0.12 * p.vol);
          triggerTone(ctx, t0 + 0.055, 0.17, 155, 64, "sine", 0.085 * p.vol);
          break;
        case "pass":
          triggerTone(ctx, t0, 0.075, 360, 290, "sine", p.toneVol * 0.72);
          break;
        case "select":
          triggerTone(ctx, t0, 0.024, 520, 410, "sine", p.toneVol * 0.35);
          break;
        case "illegal":
          triggerTone(ctx, t0, 0.09, 175, 130, "sawtooth", p.toneVol * 0.42);
          break;
        case "win":
          playWoodTap(ctx, t0, p, false);
          triggerTone(ctx, t0 + 0.02, 0.14, 523.25, 523.25, "sine", p.toneVol * 0.95);
          triggerTone(ctx, t0 + 0.11, 0.14, 659.25, 659.25, "sine", p.toneVol * 0.95);
          triggerTone(ctx, t0 + 0.2, 0.28, 783.99, 783.99, "sine", p.toneVol * 1.0);
          break;
        case "draw":
          playWoodTap(ctx, t0, p, false);
          triggerTone(ctx, t0 + 0.02, 0.14, 392.0, 392.0, "sine", p.toneVol * 0.8);
          triggerTone(ctx, t0 + 0.14, 0.22, 349.23, 349.23, "sine", p.toneVol * 0.8);
          break;
        case "loss":
        case "resign":
          playWoodTap(ctx, t0, p, false);
          triggerTone(ctx, t0 + 0.02, 0.15, 349.23, 329.63, "sine", p.toneVol * 0.85);
          triggerTone(ctx, t0 + 0.14, 0.24, 293.66, 261.63, "sine", p.toneVol * 0.85);
          break;
        default:
          playWoodTap(ctx, t0, p, false);
          break;
      }
      return true;
    } catch {
      return false;
    }
  }

  function svgSpeakerIcon(enabled) {
    return enabled
      ? `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`
      : `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><line x1="23" y1="9" x2="17" y2="15"></line><line x1="17" y1="9" x2="23" y2="15"></line></svg>`;
  }

  if (typeof document !== "undefined") {
    const unlockOnce = () => {
      if (isEnabled()) unlock();
    };
    document.addEventListener("pointerdown", unlockOnce, { once: true, passive: true });
    document.addEventListener("keydown", unlockOnce, { once: true, passive: true });
    if (typeof root.addEventListener === "function") {
      root.addEventListener("storage", (e) => {
        if (!e.key || e.key === STORAGE_KEY) {
          try {
            document.dispatchEvent(new CustomEvent("vaibhav:sound-pack-change", { detail: { pack: getPack() } }));
          } catch {
            // ignore
          }
        }
      });
    }
  }

  const api = {
    STORAGE_KEY,
    PACKS,
    getPack,
    setPack,
    isEnabled,
    unlock,
    play,
    svgSpeakerIcon,
  };

  root.VaibhavSounds = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
