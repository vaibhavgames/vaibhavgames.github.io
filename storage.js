(function (root) {
  "use strict";

  const STORAGE_KEY = "vaibhav_games_data_v1";
  const LEGACY_TTT_KEY = "vaibhav_ttt_scores_v1";
  const MAX_HISTORY_PER_GAME = 100;
  const MAX_RATING_HISTORY = 100;

  const Glicko2 =
    root.VaibhavGlicko2 ||
    (typeof require === "function" ? require("./glicko2.js") : null);

  const GAME_META = {
    arimaa: { id: "arimaa", name: "Arimaa", icon: "🐘", path: "arimaa/" },
    chess: { id: "chess", name: "Chess", icon: "♞", path: "chess/" },
    "connect-four": { id: "connect-four", name: "Connect Four", icon: "🔴", path: "connect-four/" },
    draughts: { id: "draughts", name: "Draughts", icon: "⛀", path: "draughts/" },
    go: { id: "go", name: "Go", icon: "⚫", path: "go/" },
    othello: { id: "othello", name: "Othello", icon: "⚪", path: "othello/" },
    shogi: { id: "shogi", name: "Shogi", icon: "将", path: "shogi/" },
    "tic-tac-toe": { id: "tic-tac-toe", name: "Tic-Tac-Toe", icon: "✕◯", path: "tic-tac-toe/" },
  };

  const GAME_IDS = Object.keys(GAME_META);

  const DIFFICULTY_LEVELS = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const LEGACY_DIFFICULTY_MAP = { easy: "2", medium: "4", hard: "7" };

  function normalizeDifficulty(value, fallback = "4") {
    const s = String(value ?? "");
    if (DIFFICULTY_LEVELS.includes(s)) return s;
    if (LEGACY_DIFFICULTY_MAP[s]) return LEGACY_DIFFICULTY_MAP[s];
    return fallback;
  }

  const DEFAULT_PREFERENCES = {
    arimaa: { mode: "ai", difficulty: "4", humanColor: "g", soundEnabled: true },
    chess: { mode: "ai", difficulty: "4", humanColor: "w", timeControl: "off", soundEnabled: true },
    "connect-four": { mode: "ai", difficulty: "4", humanColor: "r", timeControl: "off", soundEnabled: true },
    draughts: { variant: "international", mode: "ai", difficulty: "4", humanColor: "w", timeControl: "off", soundEnabled: true },
    go: { variant: "9x9", mode: "ai", difficulty: "4", humanColor: "b", timeControl: "off", soundEnabled: true },
    othello: { mode: "ai", difficulty: "4", humanColor: "b", timeControl: "off", soundEnabled: true },
    shogi: { mode: "ai", difficulty: "4", humanColor: "b", timeControl: "off", pieceSet: "english", soundEnabled: true },
    "tic-tac-toe": { mode: "ai", difficulty: "4", humanSymbol: "X", soundEnabled: true },
  };

  let memoryFallback = null;

  function hasLocalStorage() {
    try {
      return typeof root.localStorage !== "undefined" && root.localStorage !== null;
    } catch {
      return false;
    }
  }

  function createEmptyModeBucket() {
    return { played: 0, wins: 0, losses: 0, draws: 0 };
  }

  function createEmptyVariantBucket() {
    return {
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
  }

  function createDefaultEngineRatings(gameId) {
    const out = {};
    for (const diff of DIFFICULTY_LEVELS) {
      out[diff] = Glicko2
        ? Glicko2.createEngineRating(gameId, diff)
        : { rating: 1500, rd: 150, vol: 0.09, games: 0, lastDelta: null, updatedAt: null };
    }
    return out;
  }

  function createEmptyGameStats(gameId) {
    const base = {
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      resignations: 0,
      totalMoves: 0,
      totalDurationMs: 0,
      currentStreak: 0,
      bestStreak: 0,
      lastPlayedAt: null,
      rating: Glicko2
        ? Glicko2.createPlayerRating()
        : { rating: 1500, rd: 500, vol: 0.09, games: 0, peakRating: 1500, lastDelta: null, updatedAt: null },
      engineRatings: createDefaultEngineRatings(gameId),
      ratingHistory: [],
      byMode: {
        ai: createEmptyModeBucket(),
        pvp: { played: 0, p1Wins: 0, p2Wins: 0, draws: 0 },
      },
      byDifficulty: {
        "1": createEmptyModeBucket(),
        "2": createEmptyModeBucket(),
        "3": createEmptyModeBucket(),
        "4": createEmptyModeBucket(),
        "5": createEmptyModeBucket(),
        "6": createEmptyModeBucket(),
        "7": createEmptyModeBucket(),
        "8": createEmptyModeBucket(),
      },
      byVariant: {},
    };

    if (gameId === "draughts") {
      base.byVariant = {
        international: createEmptyVariantBucket(),
      };
    }

    if (gameId === "go") {
      base.byVariant = {
        "9x9": createEmptyVariantBucket(),
        "13x13": createEmptyVariantBucket(),
      };
    }

    if (gameId === "tic-tac-toe") {
      base.scoreboard = { X: 0, O: 0, draw: 0 };
    }

    return base;
  }

  function createDefaultStore() {
    const preferences = {};
    const stats = {};
    const activeGames = {};
    const history = {};

    for (const id of GAME_IDS) {
      preferences[id] = { ...DEFAULT_PREFERENCES[id] };
      stats[id] = createEmptyGameStats(id);
      activeGames[id] = null;
      history[id] = [];
    }

    return {
      version: 1,
      settings: { soundEnabled: true },
      preferences,
      stats,
      activeGames,
      history,
    };
  }

  function mergeBucket(target, source) {
    if (!source || typeof source !== "object") return target;
    for (const key of Object.keys(target)) {
      if (Number.isFinite(source[key]) && source[key] >= 0) {
        target[key] = source[key];
      }
    }
    return target;
  }

  function normalizeGameStats(gameId, rawStats) {
    const fresh = createEmptyGameStats(gameId);
    if (!rawStats || typeof rawStats !== "object") return fresh;

    const numericFields = [
      "gamesPlayed",
      "wins",
      "losses",
      "draws",
      "resignations",
      "totalMoves",
      "totalDurationMs",
      "currentStreak",
      "bestStreak",
    ];
    for (const field of numericFields) {
      if (Number.isFinite(rawStats[field]) && rawStats[field] >= 0) {
        fresh[field] = rawStats[field];
      }
    }
    if (Number.isFinite(rawStats.lastPlayedAt)) {
      fresh.lastPlayedAt = rawStats.lastPlayedAt;
    }

    if (Glicko2) {
      fresh.rating = Glicko2.normalizeRating(rawStats.rating, fresh.rating);
      if (rawStats.engineRatings && typeof rawStats.engineRatings === "object") {
        for (const diff of DIFFICULTY_LEVELS) {
          fresh.engineRatings[diff] = Glicko2.normalizeRating(
            rawStats.engineRatings[diff],
            fresh.engineRatings[diff]
          );
        }
      }
    }
    if (Array.isArray(rawStats.ratingHistory)) {
      fresh.ratingHistory = rawStats.ratingHistory
        .filter((pt) => pt && typeof pt === "object" && Number.isFinite(pt.rating))
        .slice(-MAX_RATING_HISTORY)
        .map((pt) => ({
          ts: Number.isFinite(pt.ts) ? pt.ts : 0,
          rating: Math.round(pt.rating),
          rd: Number.isFinite(pt.rd) ? Math.round(pt.rd) : 500,
          delta: Number.isFinite(pt.delta) ? Math.round(pt.delta) : 0,
          diff: pt.diff ? String(pt.diff) : null,
          outcome: pt.outcome || "draw",
        }));
    }

    if (rawStats.byMode && typeof rawStats.byMode === "object") {
      mergeBucket(fresh.byMode.ai, rawStats.byMode.ai);
      mergeBucket(fresh.byMode.pvp, rawStats.byMode.pvp);
    }

    if (rawStats.byDifficulty && typeof rawStats.byDifficulty === "object") {
      for (const diff of DIFFICULTY_LEVELS) {
        mergeBucket(fresh.byDifficulty[diff], rawStats.byDifficulty[diff]);
      }
      for (const legacyDiff of ["easy", "medium", "hard"]) {
        const src = rawStats.byDifficulty[legacyDiff];
        if (src && typeof src === "object" && Number(src.played) > 0) {
          fresh.byDifficulty[legacyDiff] = mergeBucket(createEmptyModeBucket(), src);
        }
      }
    }

    if (rawStats.byVariant && typeof rawStats.byVariant === "object") {
      for (const [variantKey, variantVal] of Object.entries(rawStats.byVariant)) {
        const vb = mergeBucket(createEmptyVariantBucket(), variantVal);
        if (vb.aiPlayed === 0 && vb.pvpPlayed === 0 && (vb.wins + vb.losses + vb.draws) > 0) {
          vb.aiPlayed = vb.wins + vb.losses + vb.draws;
        }
        fresh.byVariant[variantKey] = vb;
      }
    }

    if (gameId === "tic-tac-toe" && rawStats.scoreboard && typeof rawStats.scoreboard === "object") {
      fresh.scoreboard = {
        X: Number.isFinite(rawStats.scoreboard.X) && rawStats.scoreboard.X >= 0 ? rawStats.scoreboard.X : 0,
        O: Number.isFinite(rawStats.scoreboard.O) && rawStats.scoreboard.O >= 0 ? rawStats.scoreboard.O : 0,
        draw: Number.isFinite(rawStats.scoreboard.draw) && rawStats.scoreboard.draw >= 0 ? rawStats.scoreboard.draw : 0,
      };
    }

    return fresh;
  }

  function isValidGameId(gameId) {
    return typeof gameId === "string" && Object.prototype.hasOwnProperty.call(GAME_META, gameId);
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function sanitizeRatingChange(raw) {
    if (!isPlainObject(raw)) return null;
    const nums = ["playerBefore", "playerAfter", "playerDelta", "playerRdAfter", "engineBefore", "engineAfter", "engineDelta"];
    if (!Number.isFinite(raw.playerBefore) || !Number.isFinite(raw.playerAfter)) return null;
    const out = { ...raw };
    for (const k of nums) {
      if (raw[k] !== undefined && raw[k] !== null) {
        out[k] = Number.isFinite(raw[k]) ? raw[k] : 0;
      }
    }
    if (out.playerDelta === undefined) out.playerDelta = Math.round(out.playerAfter - out.playerBefore);
    return out;
  }

  function sanitizeHistoryEntry(entry, gameId) {
    if (!isPlainObject(entry) || !entry.id) return null;
    const moves = Array.isArray(entry.moves) ? entry.moves.slice(0, 1000) : [];
    const safeMoveCount = Number.isFinite(entry.moveCount) && entry.moveCount >= 0
      ? Math.floor(entry.moveCount)
      : moves.length;
    const safeEndedAt = Number.isFinite(entry.endedAt) ? entry.endedAt : null;
    const safeStartedAt = Number.isFinite(entry.startedAt) ? entry.startedAt : safeEndedAt;
    const safeDurationMs = Number.isFinite(entry.durationMs) && entry.durationMs >= 0 ? entry.durationMs : 0;
    const mode = entry.mode === "pvp" ? "pvp" : "ai";
    const difficulty = mode === "ai" ? normalizeDifficulty(entry.difficulty, "4") : null;
    return {
      ...entry,
      id: String(entry.id),
      game: isValidGameId(entry.game) ? entry.game : gameId,
      variant: typeof entry.variant === "string" ? entry.variant : null,
      mode,
      difficulty,
      humanSide: typeof entry.humanSide === "string" ? entry.humanSide : null,
      winnerSide: typeof entry.winnerSide === "string" ? entry.winnerSide : null,
      outcomeForUser: typeof entry.outcomeForUser === "string" ? entry.outcomeForUser : "draw",
      endReason: typeof entry.endReason === "string" ? entry.endReason : "finished",
      resultLabel: typeof entry.resultLabel === "string" ? entry.resultLabel : "Game finished",
      moveCount: safeMoveCount,
      moves,
      startedAt: safeStartedAt,
      endedAt: safeEndedAt,
      durationMs: safeDurationMs,
      ratingChange: sanitizeRatingChange(entry.ratingChange),
    };
  }

  function normalizeStore(raw) {
    const store = createDefaultStore();
    if (!isPlainObject(raw)) return store;

    const hasGlobalSound = isPlainObject(raw.settings) && typeof raw.settings.soundEnabled === "boolean";
    if (hasGlobalSound) {
      store.settings.soundEnabled = raw.settings.soundEnabled;
    } else if (isPlainObject(raw.preferences)) {
      const explicitVals = GAME_IDS
        .map((id) => (isPlainObject(raw.preferences[id]) ? raw.preferences[id].soundEnabled : undefined))
        .filter((v) => typeof v === "boolean");
      if (explicitVals.length > 0 && explicitVals.every((v) => v === false)) {
        store.settings.soundEnabled = false;
      }
    }

    for (const id of GAME_IDS) {
      if (raw.preferences && isPlainObject(raw.preferences[id])) {
        store.preferences[id] = { ...store.preferences[id], ...raw.preferences[id] };
      }
      store.preferences[id].soundEnabled = store.settings.soundEnabled;
      if (raw.stats && isPlainObject(raw.stats[id])) {
        store.stats[id] = normalizeGameStats(id, raw.stats[id]);
      }
      if (raw.activeGames && isPlainObject(raw.activeGames[id])) {
        store.activeGames[id] = raw.activeGames[id];
      }
      if (raw.history && Array.isArray(raw.history[id])) {
        store.history[id] = raw.history[id]
          .map((entry) => sanitizeHistoryEntry(entry, id))
          .filter(Boolean)
          .slice(0, MAX_HISTORY_PER_GAME);
      }
    }

    return store;
  }

  function readLegacyTttScores() {
    if (!hasLocalStorage()) return null;
    try {
      const raw = root.localStorage.getItem(LEGACY_TTT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return {
        X: Number.isFinite(parsed.X) && parsed.X >= 0 ? parsed.X : 0,
        O: Number.isFinite(parsed.O) && parsed.O >= 0 ? parsed.O : 0,
        draw: Number.isFinite(parsed.draw) && parsed.draw >= 0 ? parsed.draw : 0,
      };
    } catch {
      return null;
    }
  }

  function syncLegacyTttScores(scoreboard) {
    if (!hasLocalStorage() || !scoreboard) return;
    try {
      root.localStorage.setItem(LEGACY_TTT_KEY, JSON.stringify(scoreboard));
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }

  function loadStore() {
    if (!hasLocalStorage()) {
      if (!memoryFallback) memoryFallback = createDefaultStore();
      return normalizeStore(memoryFallback);
    }

    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = createDefaultStore();
        const legacy = readLegacyTttScores();
        if (legacy) {
          fresh.stats["tic-tac-toe"].scoreboard = legacy;
        }
        return fresh;
      }
      const parsed = JSON.parse(raw);
      const normalized = normalizeStore(parsed);
      return normalized;
    } catch {
      if (memoryFallback) return normalizeStore(memoryFallback);
      return createDefaultStore();
    }
  }

  function trimHistoryForQuota(historyMap) {
    let trimmed = false;
    for (const id of GAME_IDS) {
      if (historyMap[id].length > 10) {
        historyMap[id] = historyMap[id].slice(0, Math.floor(historyMap[id].length / 2));
        trimmed = true;
      }
    }
    return trimmed;
  }

  function saveStore(store) {
    memoryFallback = store;
    if (!hasLocalStorage()) return true;

    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      return true;
    } catch {
      // Attempt graceful quota recovery on a cloned history map so failed saves don't corrupt in-memory data.
      try {
        const candidate = { ...store, history: { ...store.history } };
        while (trimHistoryForQuota(candidate.history)) {
          try {
            root.localStorage.setItem(STORAGE_KEY, JSON.stringify(candidate));
            store.history = candidate.history;
            memoryFallback = store;
            return true;
          } catch {
            // Keep trimming until it fits or reaches the floor.
          }
        }
      } catch {
        // Ignore storage errors in restricted browsing contexts.
      }
      return false;
    }
  }

  function generateId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function getPreferences(gameId) {
    if (!isValidGameId(gameId)) return {};
    const store = loadStore();
    const merged = { ...DEFAULT_PREFERENCES[gameId], ...store.preferences[gameId] };
    merged.difficulty = normalizeDifficulty(merged.difficulty, "4");
    merged.soundEnabled = store.settings ? store.settings.soundEnabled !== false : merged.soundEnabled !== false;
    return merged;
  }

  function savePreferences(gameId, prefs) {
    if (!isValidGameId(gameId) || !prefs || typeof prefs !== "object") return false;
    const store = loadStore();
    store.preferences[gameId] = { ...store.preferences[gameId], ...prefs };
    if (typeof prefs.soundEnabled === "boolean") {
      store.settings = store.settings || { soundEnabled: true };
      store.settings.soundEnabled = prefs.soundEnabled;
      for (const id of GAME_IDS) {
        store.preferences[id].soundEnabled = prefs.soundEnabled;
      }
    }
    return saveStore(store);
  }

  function isSoundEnabled() {
    const store = loadStore();
    return store.settings ? store.settings.soundEnabled !== false : true;
  }

  function setSoundEnabled(enabled) {
    const store = loadStore();
    const val = Boolean(enabled);
    store.settings = store.settings || { soundEnabled: val };
    store.settings.soundEnabled = val;
    for (const id of GAME_IDS) {
      store.preferences[id].soundEnabled = val;
    }
    return saveStore(store);
  }

  function getActiveGame(gameId) {
    if (!isValidGameId(gameId)) return null;
    const store = loadStore();
    return store.activeGames[gameId] || null;
  }

  function saveActiveGame(gameId, activeState) {
    if (!isValidGameId(gameId)) return false;
    const store = loadStore();
    store.activeGames[gameId] = activeState || null;
    return saveStore(store);
  }

  function clearActiveGame(gameId) {
    if (!isValidGameId(gameId)) return false;
    const store = loadStore();
    store.activeGames[gameId] = null;
    return saveStore(store);
  }

  function hasResumableGame(gameId) {
    const active = getActiveGame(gameId);
    if (!active || active.isFinished) return false;
    return Boolean(active.hasProgress);
  }

  function getStats(gameId) {
    if (!isValidGameId(gameId)) return null;
    const store = loadStore();
    return store.stats[gameId];
  }

  function getPlayerRating(gameId) {
    if (!isValidGameId(gameId)) return null;
    const s = getStats(gameId);
    return s && s.rating ? { ...s.rating } : null;
  }

  function getEngineRating(gameId, difficulty) {
    if (!isValidGameId(gameId)) return null;
    const s = getStats(gameId);
    const key = normalizeDifficulty(difficulty, "4");
    const r = s && s.engineRatings ? s.engineRatings[key] : null;
    return r ? { ...r } : null;
  }

  function getAllEngineRatings(gameId) {
    if (!isValidGameId(gameId)) return null;
    const s = getStats(gameId);
    const out = {};
    for (const diff of DIFFICULTY_LEVELS) {
      out[diff] = s && s.engineRatings && s.engineRatings[diff]
        ? { ...s.engineRatings[diff] }
        : (Glicko2 ? Glicko2.createEngineRating(gameId, diff) : null);
    }
    return out;
  }

  function getRatingHistory(gameId) {
    if (!isValidGameId(gameId)) return [];
    const s = getStats(gameId);
    return s && Array.isArray(s.ratingHistory) ? s.ratingHistory.map((pt) => ({ ...pt })) : [];
  }

  function getAllStats() {
    const store = loadStore();
    return store.stats;
  }

  function getAggregateStats() {
    const store = loadStore();
    const agg = {
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      aiPlayed: 0,
      pvpPlayed: 0,
      resignations: 0,
      totalMoves: 0,
      totalDurationMs: 0,
      bestStreak: 0,
      lastPlayedAt: null,
    };

    for (const id of GAME_IDS) {
      const s = store.stats[id];
      agg.gamesPlayed += s.gamesPlayed;
      agg.wins += s.wins;
      agg.losses += s.losses;
      agg.draws += s.draws;
      agg.aiPlayed += s.byMode.ai.played;
      agg.pvpPlayed += s.byMode.pvp.played;
      agg.resignations += s.resignations;
      agg.totalMoves += s.totalMoves;
      agg.totalDurationMs += s.totalDurationMs;
      if (s.bestStreak > agg.bestStreak) agg.bestStreak = s.bestStreak;
      if (s.lastPlayedAt && (!agg.lastPlayedAt || s.lastPlayedAt > agg.lastPlayedAt)) {
        agg.lastPlayedAt = s.lastPlayedAt;
      }
    }

    return agg;
  }

  function getScoreboard(gameId) {
    if (!isValidGameId(gameId)) return { X: 0, O: 0, draw: 0 };
    const store = loadStore();
    const s = store.stats[gameId];
    if (!s || !s.scoreboard) return { X: 0, O: 0, draw: 0 };
    return { ...s.scoreboard };
  }

  function setScoreboard(gameId, scoreboard) {
    if (!isValidGameId(gameId)) return false;
    const store = loadStore();
    const clean = {
      X: Number.isFinite(scoreboard?.X) && scoreboard.X >= 0 ? scoreboard.X : 0,
      O: Number.isFinite(scoreboard?.O) && scoreboard.O >= 0 ? scoreboard.O : 0,
      draw: Number.isFinite(scoreboard?.draw) && scoreboard.draw >= 0 ? scoreboard.draw : 0,
    };
    store.stats[gameId].scoreboard = clean;
    if (gameId === "tic-tac-toe") {
      syncLegacyTttScores(clean);
    }
    return saveStore(store);
  }

  function recordCompletedGame(gameId, record) {
    if (!isValidGameId(gameId) || !record || typeof record !== "object") return null;

    const store = loadStore();
    const stats = store.stats[gameId];
    const now = Number.isFinite(record.endedAt) ? record.endedAt : Date.now();
    const startedAt = Number.isFinite(record.startedAt) ? record.startedAt : now;
    const durationMs = Math.max(0, Number.isFinite(record.durationMs) ? record.durationMs : now - startedAt);
    const moveCount = Math.max(0, Number.isFinite(record.moveCount) ? record.moveCount : (Array.isArray(record.moves) ? record.moves.length : 0));
    const mode = record.mode === "pvp" ? "pvp" : "ai";
    const difficulty = mode === "ai"
      ? normalizeDifficulty(record.difficulty, "4")
      : null;

    stats.gamesPlayed += 1;
    stats.totalMoves += moveCount;
    stats.totalDurationMs += durationMs;
    stats.lastPlayedAt = now;
    if (record.endReason === "resignation") {
      stats.resignations += 1;
    }

    let ratingChange = null;
    if (mode === "ai") {
      stats.byMode.ai.played += 1;
      const diffBucket = difficulty ? stats.byDifficulty[difficulty] : null;
      if (diffBucket) diffBucket.played += 1;

      if (record.outcomeForUser === "win") {
        stats.wins += 1;
        stats.byMode.ai.wins += 1;
        if (diffBucket) diffBucket.wins += 1;
        stats.currentStreak += 1;
        if (stats.currentStreak > stats.bestStreak) {
          stats.bestStreak = stats.currentStreak;
        }
      } else if (record.outcomeForUser === "loss") {
        stats.losses += 1;
        stats.byMode.ai.losses += 1;
        if (diffBucket) diffBucket.losses += 1;
        stats.currentStreak = 0;
      } else {
        stats.draws += 1;
        stats.byMode.ai.draws += 1;
        if (diffBucket) diffBucket.draws += 1;
      }

      if (Glicko2 && difficulty && stats.engineRatings && stats.engineRatings[difficulty]) {
        const playerScore =
          record.outcomeForUser === "win" ? 1 : record.outcomeForUser === "loss" ? 0 : 0.5;
        const updated = Glicko2.updatePair(
          stats.rating,
          stats.engineRatings[difficulty],
          playerScore,
          now
        );
        stats.rating = updated.player;
        stats.engineRatings[difficulty] = updated.engine;
        ratingChange = updated.ratingChange;
        if (!Array.isArray(stats.ratingHistory)) stats.ratingHistory = [];
        stats.ratingHistory.push({
          ts: now,
          rating: ratingChange.playerAfter,
          rd: ratingChange.playerRdAfter,
          delta: ratingChange.playerDelta,
          diff: difficulty,
          outcome: record.outcomeForUser || "draw",
        });
        if (stats.ratingHistory.length > MAX_RATING_HISTORY) {
          stats.ratingHistory = stats.ratingHistory.slice(-MAX_RATING_HISTORY);
        }
      }
    } else {
      stats.byMode.pvp.played += 1;
      if (record.outcomeForUser === "p1_win") {
        stats.byMode.pvp.p1Wins += 1;
      } else if (record.outcomeForUser === "p2_win") {
        stats.byMode.pvp.p2Wins += 1;
      } else {
        stats.byMode.pvp.draws += 1;
      }
    }

    if (record.variant) {
      if (!stats.byVariant[record.variant]) {
        stats.byVariant[record.variant] = createEmptyVariantBucket();
      }
      const vb = stats.byVariant[record.variant];
      vb.played += 1;
      if (mode === "ai") {
        vb.aiPlayed += 1;
        if (record.outcomeForUser === "win") vb.wins += 1;
        else if (record.outcomeForUser === "loss") vb.losses += 1;
        else vb.draws += 1;
      } else {
        vb.pvpPlayed += 1;
        if (record.outcomeForUser === "p1_win") vb.p1Wins += 1;
        else if (record.outcomeForUser === "p2_win") vb.p2Wins += 1;
        else vb.pvpDraws += 1;
      }
    }

    const entry = {
      id: generateId(),
      game: gameId,
      variant: record.variant || null,
      mode,
      difficulty,
      humanSide: record.humanSide || null,
      winnerSide: record.winnerSide || null,
      outcomeForUser: record.outcomeForUser || "draw",
      endReason: record.endReason || "finished",
      resultLabel: record.resultLabel || "Game finished",
      moveCount,
      moves: Array.isArray(record.moves) ? record.moves.slice(0, 1000) : [],
      initialBoard: record.initialBoard || null,
      finalBoard: record.finalBoard || null,
      startedAt,
      endedAt: now,
      durationMs,
      ratingChange,
    };

    store.history[gameId].unshift(entry);
    if (store.history[gameId].length > MAX_HISTORY_PER_GAME) {
      store.history[gameId] = store.history[gameId].slice(0, MAX_HISTORY_PER_GAME);
    }

    saveStore(store);
    return entry;
  }

  function getHistory(gameId) {
    if (!isValidGameId(gameId)) return [];
    const store = loadStore();
    return store.history[gameId] || [];
  }

  function getAllHistory(limit = 50) {
    const store = loadStore();
    const combined = [];
    for (const id of GAME_IDS) {
      for (const entry of store.history[id]) {
        combined.push(entry);
      }
    }
    combined.sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
    return limit > 0 ? combined.slice(0, limit) : combined;
  }

  function deleteHistoryEntry(gameId, entryId) {
    if (!isValidGameId(gameId) || !entryId) return false;
    const store = loadStore();
    const before = store.history[gameId].length;
    store.history[gameId] = store.history[gameId].filter((e) => e.id !== entryId);
    if (store.history[gameId].length === before) return false;
    return saveStore(store);
  }

  function clearGameData(gameId, options = {}) {
    if (!isValidGameId(gameId)) return false;
    const { stats = true, history = true, active = false } = options;
    const store = loadStore();

    if (stats) {
      const preservedScoreboard =
        gameId === "tic-tac-toe" && options.keepScoreboard
          ? store.stats[gameId].scoreboard
          : { X: 0, O: 0, draw: 0 };
      store.stats[gameId] = createEmptyGameStats(gameId);
      if (gameId === "tic-tac-toe") {
        store.stats[gameId].scoreboard = preservedScoreboard;
        syncLegacyTttScores(preservedScoreboard);
      }
    }
    if (history) {
      store.history[gameId] = [];
    }
    if (active) {
      store.activeGames[gameId] = null;
    }
    return saveStore(store);
  }

  function clearAllData() {
    const fresh = createDefaultStore();
    syncLegacyTttScores({ X: 0, O: 0, draw: 0 });
    return saveStore(fresh);
  }

  function exportAllData() {
    const store = loadStore();
    return JSON.stringify(
      {
        app: "Vaibhav Games",
        version: 1,
        exportedAt: new Date().toISOString(),
        data: store,
      },
      null,
      2
    );
  }

  function importAllData(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const rawData = isPlainObject(parsed) && parsed.data !== undefined ? parsed.data : parsed;
      if (!isPlainObject(rawData)) {
        return { ok: false, error: "Invalid Vaibhav Games backup file." };
      }
      const sections = ["stats", "history", "preferences", "settings", "activeGames"];
      let hasAnySection = false;
      for (const key of sections) {
        if (rawData[key] !== undefined && rawData[key] !== null) {
          if (!isPlainObject(rawData[key])) {
            return { ok: false, error: "Invalid Vaibhav Games backup file." };
          }
          hasAnySection = true;
        }
      }
      if (!hasAnySection) {
        return { ok: false, error: "Invalid Vaibhav Games backup file." };
      }
      const normalized = normalizeStore(rawData);
      if (!saveStore(normalized)) {
        return { ok: false, error: "Could not save imported backup to local storage." };
      }
      if (normalized.stats["tic-tac-toe"] && normalized.stats["tic-tac-toe"].scoreboard) {
        syncLegacyTttScores(normalized.stats["tic-tac-toe"].scoreboard);
      }
      const totalGames = GAME_IDS.reduce((sum, id) => sum + normalized.history[id].length, 0);
      return { ok: true, totalGames };
    } catch {
      return { ok: false, error: "Could not parse JSON backup file." };
    }
  }

  const api = {
    STORAGE_KEY,
    LEGACY_TTT_KEY,
    MAX_HISTORY_PER_GAME,
    GAME_META,
    GAME_IDS,
    DIFFICULTY_LEVELS,
    normalizeDifficulty,
    getPreferences,
    savePreferences,
    isSoundEnabled,
    setSoundEnabled,
    getActiveGame,
    saveActiveGame,
    clearActiveGame,
    hasResumableGame,
    getStats,
    getAllStats,
    getAggregateStats,
    getPlayerRating,
    getEngineRating,
    getAllEngineRatings,
    getRatingHistory,
    getScoreboard,
    setScoreboard,
    recordCompletedGame,
    getHistory,
    getAllHistory,
    deleteHistoryEntry,
    clearGameData,
    clearAllData,
    exportAllData,
    importAllData,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.VaibhavStorage = api;
})(typeof window !== "undefined" ? window : globalThis);
