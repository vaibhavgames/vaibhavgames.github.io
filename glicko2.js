(function (root) {
  "use strict";

  // Lichess-style Glicko-2 constants (Mark Glickman specification).
  const SCALE = 173.7178;
  const DEFAULT_RATING = 1500;
  const DEFAULT_RD = 500;
  const DEFAULT_ENGINE_RD = 150;
  const DEFAULT_VOL = 0.09;
  const TAU = 0.75;
  const MIN_RD = 45;
  const MAX_RD = 500;
  const MIN_RATING = 400;
  const PROVISIONAL_RD = 110;
  const EPSILON = 0.000001;
  const MAX_ITERATIONS = 100;

  // Initial calibrated engine ratings per game & difficulty level (1-8).
  const ENGINE_INITIAL_RATINGS = {
    chess: {
      "1": 700,
      "2": 1000,
      "3": 1300,
      "4": 1550,
      "5": 1850,
      "6": 2200,
      "7": 2600,
      "8": 3190,
    },
    arimaa: {
      "1": 750,
      "2": 1000,
      "3": 1250,
      "4": 1500,
      "5": 1750,
      "6": 2000,
      "7": 2250,
      "8": 2550,
    },
    draughts: {
      "1": 750,
      "2": 1000,
      "3": 1250,
      "4": 1500,
      "5": 1800,
      "6": 2100,
      "7": 2400,
      "8": 2750,
    },
    "tic-tac-toe": {
      "1": 600,
      "2": 850,
      "3": 1100,
      "4": 1350,
      "5": 1600,
      "6": 1850,
      "7": 2100,
      "8": 2400,
    },
    othello: {
      "1": 750,
      "2": 1000,
      "3": 1250,
      "4": 1500,
      "5": 1750,
      "6": 2000,
      "7": 2250,
      "8": 2500,
    },
    "connect-four": {
      "1": 650,
      "2": 900,
      "3": 1150,
      "4": 1400,
      "5": 1650,
      "6": 1900,
      "7": 2150,
      "8": 2450,
    },
    shogi: {
      "1": 750,
      "2": 1000,
      "3": 1250,
      "4": 1500,
      "5": 1750,
      "6": 2000,
      "7": 2250,
      "8": 2500,
    },
    go: {
      "1": 700,
      "2": 950,
      "3": 1200,
      "4": 1450,
      "5": 1700,
      "6": 1950,
      "7": 2200,
      "8": 2450,
    },
  };

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function round2(val) {
    return Math.round(val * 100) / 100;
  }

  function getEngineInitialRating(gameId, difficulty) {
    const map = ENGINE_INITIAL_RATINGS[gameId];
    const key = String(difficulty ?? "4");
    if (map && Number.isFinite(map[key])) return map[key];
    return DEFAULT_RATING;
  }

  function createPlayerRating(overrides = {}) {
    const rating = Number.isFinite(overrides.rating) ? Math.max(MIN_RATING, overrides.rating) : DEFAULT_RATING;
    const rd = Number.isFinite(overrides.rd) ? clamp(overrides.rd, MIN_RD, MAX_RD) : DEFAULT_RD;
    const vol = Number.isFinite(overrides.vol) && overrides.vol > 0 ? clamp(overrides.vol, 0.01, 0.2) : DEFAULT_VOL;
    const games = Number.isFinite(overrides.games) && overrides.games >= 0 ? Math.floor(overrides.games) : 0;
    const peakRating = Number.isFinite(overrides.peakRating)
      ? Math.max(rating, overrides.peakRating)
      : rating;
    const lastDelta = Number.isFinite(overrides.lastDelta) ? Math.round(overrides.lastDelta) : null;
    const updatedAt = Number.isFinite(overrides.updatedAt) ? overrides.updatedAt : null;

    return { rating, rd, vol, games, peakRating, lastDelta, updatedAt };
  }

  function createEngineRating(gameId, difficulty, overrides = {}) {
    const initial = getEngineInitialRating(gameId, difficulty);
    const rating = Number.isFinite(overrides.rating) ? Math.max(MIN_RATING, overrides.rating) : initial;
    const rd = Number.isFinite(overrides.rd) ? clamp(overrides.rd, MIN_RD, MAX_RD) : DEFAULT_ENGINE_RD;
    const vol = Number.isFinite(overrides.vol) && overrides.vol > 0 ? clamp(overrides.vol, 0.01, 0.2) : DEFAULT_VOL;
    const games = Number.isFinite(overrides.games) && overrides.games >= 0 ? Math.floor(overrides.games) : 0;
    const lastDelta = Number.isFinite(overrides.lastDelta) ? Math.round(overrides.lastDelta) : null;
    const updatedAt = Number.isFinite(overrides.updatedAt) ? overrides.updatedAt : null;

    return { rating, rd, vol, games, lastDelta, updatedAt };
  }

  function normalizeRating(raw, defaults) {
    if (!raw || typeof raw !== "object") {
      return { ...defaults };
    }
    const rating = Number.isFinite(raw.rating) ? Math.max(MIN_RATING, raw.rating) : defaults.rating;
    const rd = Number.isFinite(raw.rd) ? clamp(raw.rd, MIN_RD, MAX_RD) : defaults.rd;
    const vol = Number.isFinite(raw.vol) && raw.vol > 0 ? clamp(raw.vol, 0.01, 0.2) : defaults.vol;
    const games = Number.isFinite(raw.games) && raw.games >= 0 ? Math.floor(raw.games) : defaults.games;
    const out = {
      rating,
      rd,
      vol,
      games,
      lastDelta: Number.isFinite(raw.lastDelta) ? Math.round(raw.lastDelta) : null,
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : null,
    };
    if ("peakRating" in defaults) {
      out.peakRating = Number.isFinite(raw.peakRating)
        ? Math.max(rating, raw.peakRating)
        : Math.max(rating, defaults.peakRating);
    }
    return out;
  }

  function g(phi) {
    return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
  }

  function expectedScore(mu, muJ, phiJ) {
    const exponent = clamp(-g(phiJ) * (mu - muJ), -40, 40);
    return 1 / (1 + Math.exp(exponent));
  }

  function computeNewVolatility(phi, v, delta, sigma) {
    const a = Math.log(sigma * sigma);
    const phiSq = phi * phi;
    const deltaSq = delta * delta;
    const tauSq = TAU * TAU;

    function f(x) {
      const ex = Math.exp(clamp(x, -40, 40));
      const denom = phiSq + v + ex;
      return (ex * (deltaSq - phiSq - v - ex)) / (2 * denom * denom) - (x - a) / tauSq;
    }

    let A = a;
    let B;
    if (deltaSq > phiSq + v) {
      B = Math.log(deltaSq - phiSq - v);
    } else {
      let k = 1;
      while (k < MAX_ITERATIONS && f(a - k * TAU) < 0) {
        k += 1;
      }
      B = a - k * TAU;
    }

    let fA = f(A);
    let fB = f(B);
    let iter = 0;

    while (Math.abs(B - A) > EPSILON && iter < MAX_ITERATIONS) {
      const diff = fB - fA;
      if (!Number.isFinite(diff) || Math.abs(diff) < 1e-18) break;
      const C = A + ((A - B) * fA) / diff;
      if (!Number.isFinite(C)) break;
      const fC = f(C);
      if (fC * fB <= 0) {
        A = B;
        fA = fB;
      } else {
        fA /= 2;
      }
      B = C;
      fB = fC;
      iter += 1;
    }

    const nextVol = Math.exp(clamp(A / 2, -20, 2));
    return Number.isFinite(nextVol) && nextVol > 0 ? clamp(nextVol, 0.01, 0.2) : sigma;
  }

  /**
   * Update a single participant's rating given one match outcome against an opponent.
   * @param {{ rating: number, rd: number, vol: number }} player
   * @param {{ rating: number, rd: number }} opponent
   * @param {number} score - 1 (win), 0.5 (draw), or 0 (loss)
   */
  function updateOne(player, opponent, score) {
    const rawScore = Number(score);
    const s = Number.isFinite(rawScore) ? clamp(rawScore, 0, 1) : 0.5;
    const mu = (player.rating - DEFAULT_RATING) / SCALE;
    const phi = clamp(player.rd, MIN_RD, MAX_RD) / SCALE;
    const sigma = Number.isFinite(player.vol) && player.vol > 0 ? player.vol : DEFAULT_VOL;

    const muJ = (opponent.rating - DEFAULT_RATING) / SCALE;
    const phiJ = clamp(opponent.rd, MIN_RD, MAX_RD) / SCALE;

    const gJ = g(phiJ);
    const E = expectedScore(mu, muJ, phiJ);
    const v = 1 / Math.max(gJ * gJ * E * (1 - E), 1e-12);
    const delta = v * gJ * (s - E);

    const sigmaPrime = computeNewVolatility(phi, v, delta, sigma);
    const phiStar = Math.sqrt(phi * phi + sigmaPrime * sigmaPrime);
    const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
    const muPrime = mu + phiPrime * phiPrime * gJ * (s - E);

    const newRating = round2(Math.max(MIN_RATING, DEFAULT_RATING + SCALE * muPrime));
    const newRd = round2(clamp(SCALE * phiPrime, MIN_RD, MAX_RD));

    return {
      rating: newRating,
      rd: newRd,
      vol: Math.round(sigmaPrime * 1000000) / 1000000,
    };
  }

  /**
   * Simultaneously update both player and engine ratings after a game.
   * @param {object} playerRating
   * @param {object} engineRating
   * @param {number} playerScore - 1 (player win), 0.5 (draw), or 0 (player loss)
   * @param {number} [timestamp]
   */
  function updatePair(playerRating, engineRating, playerScore, timestamp = Date.now()) {
    const rawScore = Number(playerScore);
    const s = Number.isFinite(rawScore) ? clamp(rawScore, 0, 1) : 0.5;
    const prevPlayer = {
      rating: Number.isFinite(playerRating?.rating) ? Math.max(MIN_RATING, playerRating.rating) : DEFAULT_RATING,
      rd: Number.isFinite(playerRating?.rd) ? clamp(playerRating.rd, MIN_RD, MAX_RD) : DEFAULT_RD,
      vol: Number.isFinite(playerRating?.vol) && playerRating.vol > 0 ? clamp(playerRating.vol, 0.01, 0.2) : DEFAULT_VOL,
      games: Number.isFinite(playerRating?.games) && playerRating.games >= 0 ? Math.floor(playerRating.games) : 0,
      peakRating: Number.isFinite(playerRating?.peakRating) ? playerRating.peakRating : DEFAULT_RATING,
    };
    const prevEngine = {
      rating: Number.isFinite(engineRating?.rating) ? Math.max(MIN_RATING, engineRating.rating) : DEFAULT_RATING,
      rd: Number.isFinite(engineRating?.rd) ? clamp(engineRating.rd, MIN_RD, MAX_RD) : DEFAULT_ENGINE_RD,
      vol: Number.isFinite(engineRating?.vol) && engineRating.vol > 0 ? clamp(engineRating.vol, 0.01, 0.2) : DEFAULT_VOL,
      games: Number.isFinite(engineRating?.games) && engineRating.games >= 0 ? Math.floor(engineRating.games) : 0,
    };

    const nextPlayerCore = updateOne(prevPlayer, prevEngine, s);
    const nextEngineCore = updateOne(prevEngine, prevPlayer, 1 - s);

    const playerBefore = Math.round(prevPlayer.rating);
    const playerAfter = Math.round(nextPlayerCore.rating);
    const playerDelta = playerAfter - playerBefore;

    const engineBefore = Math.round(prevEngine.rating);
    const engineAfter = Math.round(nextEngineCore.rating);
    const engineDelta = engineAfter - engineBefore;

    const player = {
      rating: nextPlayerCore.rating,
      rd: nextPlayerCore.rd,
      vol: nextPlayerCore.vol,
      games: prevPlayer.games + 1,
      peakRating: Math.max(prevPlayer.peakRating, nextPlayerCore.rating),
      lastDelta: playerDelta,
      updatedAt: timestamp,
    };

    const engine = {
      rating: nextEngineCore.rating,
      rd: nextEngineCore.rd,
      vol: nextEngineCore.vol,
      games: prevEngine.games + 1,
      lastDelta: engineDelta,
      updatedAt: timestamp,
    };

    const ratingChange = {
      playerBefore,
      playerAfter,
      playerDelta,
      playerRdAfter: Math.round(nextPlayerCore.rd),
      engineBefore,
      engineAfter,
      engineDelta,
      engineRdAfter: Math.round(nextEngineCore.rd),
    };

    return { player, engine, ratingChange };
  }

  function isProvisional(ratingObj) {
    const rd = Number.isFinite(ratingObj?.rd) ? ratingObj.rd : DEFAULT_RD;
    return rd > PROVISIONAL_RD;
  }

  function formatRating(ratingObj) {
    const r = Math.round(Number.isFinite(ratingObj?.rating) ? ratingObj.rating : DEFAULT_RATING);
    return isProvisional(ratingObj) ? `${r}?` : String(r);
  }

  function formatDelta(delta) {
    if (!Number.isFinite(delta)) return "";
    const rounded = Math.round(delta);
    if (rounded > 0) return `+${rounded}`;
    if (rounded < 0) return String(rounded);
    return "0";
  }

  const api = {
    SCALE,
    DEFAULT_RATING,
    DEFAULT_RD,
    DEFAULT_ENGINE_RD,
    DEFAULT_VOL,
    TAU,
    MIN_RD,
    MAX_RD,
    MIN_RATING,
    PROVISIONAL_RD,
    ENGINE_INITIAL_RATINGS,
    getEngineInitialRating,
    createPlayerRating,
    createEngineRating,
    normalizeRating,
    expectedScore,
    updateOne,
    updatePair,
    isProvisional,
    formatRating,
    formatDelta,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.VaibhavGlicko2 = api;
})(typeof window !== "undefined" ? window : globalThis);
