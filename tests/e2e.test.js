"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT_DIR = path.resolve(__dirname, "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function startStaticServer() {
  const requestCounts = new Map();

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, "http://127.0.0.1");
    let pathname = decodeURIComponent(reqUrl.pathname);
    requestCounts.set(pathname, (requestCounts.get(pathname) || 0) + 1);

    if (pathname.endsWith("/")) {
      pathname += "index.html";
    }
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    let filePath = path.join(ROOT_DIR, safePath);

    if (!filePath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }

    if (!fs.existsSync(filePath)) {
      const notFound = path.join(ROOT_DIR, "404.html");
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      res.end(fs.existsSync(notFound) ? fs.readFileSync(notFound) : "Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      // Match GitHub Pages HTTP caching so SW cache-revalidation behavior is exercised.
      "Cache-Control": "public, max-age=600",
    });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        requestCounts,
        resetCounts: () => requestCounts.clear(),
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

class CdpSession {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });

    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
        return;
      }
      if (msg.method) {
        const key = `${msg.sessionId || ""}::${msg.method}`;
        const list = this.listeners.get(key) || [];
        for (const fn of list) fn(msg.params, msg);
      }
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(method, fn, sessionId = "") {
    const key = `${sessionId}::${method}`;
    const list = this.listeners.get(key) || [];
    list.push(fn);
    this.listeners.set(key, list);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function launchHeadlessBrowser(executablePath) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vaibhav-games-e2e-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ];

  const proc = spawn(executablePath, args, { stdio: ["ignore", "pipe", "pipe"] });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for DevTools URL. Output:\n${stderrBuf}`)), 15000);

    const onData = (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        proc.stderr.off("data", onData);
        resolve(m[1]);
      }
    };

    proc.stderr.on("data", onData);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (${code}):\n${stderrBuf}`));
    });
  });

  const cdp = new CdpSession(wsUrl);
  await cdp.connect();

  const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
  await cdp.send("Page.enable", {}, sessionId);
  await cdp.send("Runtime.enable", {}, sessionId);
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 820,
    deviceScaleFactor: 1,
    mobile: false,
  }, sessionId);

  const errors = [];
  cdp.on("Runtime.exceptionThrown", (params) => {
    const desc =
      params?.exceptionDetails?.exception?.description ||
      params?.exceptionDetails?.text ||
      "Unknown page exception";
    errors.push(`Page exception: ${desc}`);
  }, sessionId);

  cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      errors.push(`Console error: ${text}`);
    }
  }, sessionId);

  async function evaluate(expression) {
    const res = await cdp.send(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true },
      sessionId
    );
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          "Evaluation failed"
      );
    }
    return res.result ? res.result.value : undefined;
  }

  async function waitFor(predicateJs, timeoutMs = 15000, label = "condition") {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await evaluate(`Boolean(${predicateJs})`);
      if (val) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  async function goto(url) {
    await cdp.send("Page.navigate", { url }, sessionId);
    await waitFor('document.readyState === "complete"', 15000, `load ${url}`);
    await new Promise((r) => setTimeout(r, 150));
  }

  async function setViewport(width, height, mobile = false) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    }, sessionId);
  }

  async function close() {
    cdp.close();
    const exited = new Promise((resolve) => proc.once("exit", resolve));
    proc.kill();
    await Promise.race([exited, new Promise((r) => setTimeout(r, 1500))]);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // ignore temp profile cleanup race
    }
  }

  return {
    goto,
    evaluate,
    waitFor,
    setViewport,
    clearErrors: () => {
      errors.length = 0;
    },
    getErrors: () => errors.slice(),
    close,
  };
}

const BROWSER_EXE = findBrowserExecutable();

test("Browser E2E: Hub lazy-loading, global sound sync, WASM AIs, clocks, Arimaa state, and SW caching", {
  skip: BROWSER_EXE ? false : "No Chrome/Edge binary found in environment",
  timeout: 120000,
}, async () => {
  const srv = await startStaticServer();
  const browser = await launchHeadlessBrowser(BROWSER_EXE);

  try {
    // 1. Hub load: verify lazy loading & zero horizontal overflow on desktop and mobile.
    srv.resetCounts();
    await browser.goto(`${srv.baseUrl}/`);
    await browser.waitFor('document.getElementById("hub-sound-btn") !== null', 10000, "hub render");

    const hubLoadedScripts = await browser.evaluate(`Array.from(document.scripts).filter((s) => s.src).map((s) => new URL(s.src).pathname)`);
    assert.equal(hubLoadedScripts.includes("/chess/engine.js"), false, "Hub should not eagerly load chess/engine.js");
    assert.equal(hubLoadedScripts.includes("/arimaa/engine.js"), false, "Hub should not eagerly load arimaa/engine.js");
    assert.equal(hubLoadedScripts.includes("/draughts/engine.js"), false, "Hub should not eagerly load draughts/engine.js");
    assert.equal(hubLoadedScripts.includes("/replay.js"), false, "Hub should not eagerly load replay.js");
    const hubResourcePaths = await browser.evaluate(`performance.getEntriesByType("resource").map((r) => new URL(r.name).pathname)`);
    assert.equal(hubResourcePaths.includes("/chess/engine.js"), false, "Hub page should not fetch chess/engine.js upfront");
    assert.equal(hubResourcePaths.includes("/replay.js"), false, "Hub page should not fetch replay.js upfront");
    assert.equal(
      await browser.evaluate("Boolean(window.ChessEngine || window.ArimaaEngine || window.DraughtsEngine || window.VaibhavReplay)"),
      false
    );

    const hubDesktopOverflow = await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth");
    assert.equal(hubDesktopOverflow, false, "Hub should have no horizontal overflow on desktop");

    await browser.setViewport(375, 812, true);
    const hubMobileOverflow = await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth");
    assert.equal(hubMobileOverflow, false, "Hub should have no horizontal overflow on 375px mobile");
    await browser.setViewport(1280, 820, false);

    // Seed a saved Chess game and verify lazy loading on opening the replay modal.
    await browser.evaluate(`(() => {
      window.VaibhavStorage.clearAllData();
      window.VaibhavStorage.recordCompletedGame("chess", {
        mode: "ai",
        difficulty: "4",
        humanSide: "w",
        winnerSide: "b",
        endReason: "checkmate",
        outcomeForUser: "loss",
        resultLabel: "Checkmate — AI wins (Black)",
        moveCount: 4,
        moves: ["f3", "e5", "g4", "Qh4#"],
      });
    })()`);
    await browser.goto(`${srv.baseUrl}/`);
    await browser.waitFor('document.querySelector(".hub-recent-item") !== null', 10000, "recent item");
    await browser.evaluate('document.querySelector(".hub-recent-item").click()');
    await browser.waitFor('document.getElementById("vh-replay-scrubber") !== null', 10000, "lazy replay scrubber");
    assert.equal(await browser.evaluate("Boolean(window.VaibhavReplay && window.ChessEngine)"), true);

    // 2. Global sound preference sync across Hub -> Chess -> Tic-Tac-Toe -> Hub.
    await browser.evaluate('document.getElementById("vh-stats-close-btn").click()');
    await browser.evaluate('document.getElementById("hub-sound-btn").click()');
    assert.equal(await browser.evaluate('document.getElementById("hub-sound-btn").getAttribute("aria-pressed")'), "false");

    await browser.goto(`${srv.baseUrl}/tic-tac-toe/`);
    assert.equal(await browser.evaluate('document.getElementById("sound-toggle").getAttribute("aria-pressed")'), "false");
    await browser.evaluate('document.getElementById("sound-toggle").click()');
    assert.equal(await browser.evaluate('document.getElementById("sound-toggle").getAttribute("aria-pressed")'), "true");

    // Also verify Tic-Tac-Toe play & mobile overflow
    await browser.setViewport(375, 812, true);
    assert.equal(
      await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"),
      false,
      "Tic-Tac-Toe should have no horizontal overflow on mobile"
    );
    await browser.setViewport(1280, 820, false);
    await browser.evaluate('document.querySelector(\'.cell[data-index="4"]\').click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 10000, "TTT AI reply");
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').disabled'),
      true,
      "Tic-Tac-Toe difficulty should be locked mid-round"
    );
    await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').click()');
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="4"]\').classList.contains("active")'),
      true,
      "Tic-Tac-Toe difficulty should not change mid-round"
    );
    await browser.evaluate('document.getElementById("new-round-btn").click()');
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').disabled'),
      false,
      "Tic-Tac-Toe difficulty should unlock on new round"
    );

    // Resign a Tic-Tac-Toe round after 1 move and verify both human and engine Glicko-2 ratings update.
    const tttBefore = await browser.evaluate(`({
      player: window.VaibhavStorage.getPlayerRating("tic-tac-toe").rating,
      engine: window.VaibhavStorage.getEngineRating("tic-tac-toe", "4").rating,
      chip: document.getElementById("player-rating-chip").textContent,
    })`);
    assert.equal(Math.round(tttBefore.player), 1500);
    assert.equal(Math.round(tttBefore.engine), 1350);
    assert.ok(tttBefore.chip.includes("1500?"), "TTT matchup chip should show provisional 1500?");
    await browser.evaluate('document.querySelector(\'.cell[data-index="4"]\').click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 10000, "TTT AI reply before resign");
    await browser.evaluate('document.getElementById("resign-btn").click()');
    await browser.evaluate('document.getElementById("resign-btn").click()');
    await browser.waitFor('document.getElementById("status").textContent.includes("resigned")', 5000, "TTT resign");
    const tttAfter = await browser.evaluate(`({
      player: window.VaibhavStorage.getPlayerRating("tic-tac-toe").rating,
      engine: window.VaibhavStorage.getEngineRating("tic-tac-toe", "4").rating,
      hasDelta: Boolean(document.querySelector("#player-rating-chip .rating-delta")),
      engineDelta: Boolean(document.querySelector("#engine-rating-chip .rating-delta")),
    })`);
    assert.ok(tttAfter.player < tttBefore.player, "Player rating should drop after resigning TTT");
    assert.ok(tttAfter.engine > tttBefore.engine, "Engine rating should rise after winning TTT");
    assert.equal(tttAfter.hasDelta, true, "Player rating delta badge should appear after TTT round");
    assert.equal(tttAfter.engineDelta, true, "Engine rating delta badge should appear after TTT round");

    // Verify sound synced back to Hub.
    await browser.goto(`${srv.baseUrl}/`);
    assert.equal(await browser.evaluate('document.getElementById("hub-sound-btn").getAttribute("aria-pressed")'), "true");

    // 3. Chess: 64 squares, 3+2 match clock, Stockfish 19 WASM AI move, mobile overflow.
    await browser.goto(`${srv.baseUrl}/chess/`);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board .square").length'), 64);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board .piece").length'), 32);

    await browser.setViewport(375, 812, true);
    assert.equal(
      await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"),
      false,
      "Chess should have no horizontal overflow on mobile"
    );
    await browser.setViewport(1280, 820, false);

    await browser.evaluate('document.querySelector(\'[data-clock="3+2"]\').click()');
    assert.equal(await browser.evaluate('document.getElementById("bottom-clock").textContent'), "03:00");
    assert.equal(await browser.evaluate('document.getElementById("top-clock").classList.contains("hidden")'), false);

    await browser.setViewport(375, 812, true);
    assert.equal(
      await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"),
      false,
      "Chess with active clock should have no horizontal overflow on mobile"
    );
    await browser.setViewport(1280, 820, false);

    await browser.evaluate('document.querySelector(\'[aria-label^="e2,"]\').click()');
    await browser.evaluate('document.querySelector(\'[aria-label^="e4,"]\').click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 20000, "Stockfish WASM move");
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').disabled'),
      true,
      "Chess difficulty should be locked mid-game"
    );
    await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').click()');
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="4"]\').classList.contains("active")'),
      true,
      "Chess difficulty should not change mid-game"
    );

    // 4. Draughts: International 10x10 Scan 3.1 + 3+2 clock.
    await browser.goto(`${srv.baseUrl}/draughts/`);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board .square").length'), 100);
    await browser.evaluate('document.querySelector(\'[data-clock="3+2"]\').click()');
    assert.equal(await browser.evaluate('document.getElementById("bottom-clock").textContent'), "03:00");

    await browser.evaluate(`(() => {
      const movable = Array.from(document.querySelectorAll("#board .square")).find((sq) => sq.querySelector(".piece.movable"));
      movable.click();
      const target = document.querySelector("#board .square.legal-empty, #board .square.legal-jump");
      target.click();
    })()`);
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 20000, "Scan WASM move");
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').disabled'),
      true,
      "Draughts difficulty should be locked mid-game"
    );
    await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').click()');
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="4"]\').classList.contains("active")'),
      true,
      "Draughts difficulty should not change mid-game"
    );

    // 5. Arimaa: stale flipped=true with hasProgress=false must NOT flip; Gold at bottom; bot_sharp turn; cancel mid-AI.
    await browser.evaluate(`(() => {
      const raw = JSON.parse(localStorage.getItem("vaibhav_games_data_v1"));
      raw.activeGames.arimaa = {
        mode: "ai",
        difficulty: "4",
        humanColor: "g",
        flipped: true,
        hasProgress: false,
        isFinished: false,
        game: window.ArimaaEngine ? window.ArimaaEngine.createGame(false) : { board: Array(64).fill(null), phase: "playing", turnHistory: [], turnSteps: [] },
      };
      localStorage.setItem("vaibhav_games_data_v1", JSON.stringify(raw));
    })()`);
    await browser.goto(`${srv.baseUrl}/arimaa/`);
    assert.equal(
      await browser.evaluate('document.getElementById("bottom-name").textContent'),
      "You (Gold)",
      "Fresh/no-progress Arimaa should orient You (Gold) at the bottom"
    );
    assert.match(
      await browser.evaluate('document.querySelector("#board .square").getAttribute("aria-label")'),
      /^a8, Silver/,
      "Top-left square should be a8 Silver when unflipped"
    );

    await browser.evaluate('document.getElementById("confirm-setup-btn").click()');
    await browser.waitFor('document.getElementById("status").textContent === "Gold\'s turn"', 20000, "Silver setup and Gold turn start");
    await browser.evaluate('document.querySelector(\'[aria-label^="d2,"]\').click()');
    await browser.evaluate('document.querySelector(\'[aria-label^="d3,"]\').click()');
    await browser.evaluate('document.getElementById("end-turn-btn").click()');
    await browser.waitFor('document.getElementById("turn-count").textContent === "2 turns"', 20000, "bot_sharp WASM turn");

    // Verify difficulty is locked mid-game in Arimaa.
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').disabled'),
      true,
      "Arimaa difficulty should be locked mid-game"
    );
    await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').click()');
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="4"]\').classList.contains("active")'),
      true,
      "Arimaa difficulty should not change mid-game"
    );

    // Start a new game, switch to Level 8 during setup, trigger AI search, and interrupt mid-search with New Game.
    await browser.evaluate('document.getElementById("new-game-btn").click()');
    await browser.waitFor('!document.getElementById("setup-panel").classList.contains("hidden")', 5000, "Reset to setup before Level 8");
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').disabled'),
      false,
      "Arimaa difficulty should unlock during Gold setup"
    );
    await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').click()');
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="8"]\').classList.contains("active")'),
      true,
      "Arimaa difficulty should switch to Level 8 before game starts"
    );
    await browser.evaluate('document.getElementById("confirm-setup-btn").click()');
    await browser.waitFor('document.getElementById("status").textContent === "Gold\'s turn"', 20000, "Level 8 setup and Gold turn start");
    assert.equal(
      await browser.evaluate('document.querySelector(\'[data-difficulty="4"]\').disabled'),
      true,
      "Arimaa difficulty should lock after setup is confirmed"
    );
    await browser.evaluate(`(() => {
      const sq = Array.from(document.querySelectorAll("#board .square")).find((el) => el.querySelector(".piece-token.movable"));
      sq.click();
      const target = document.querySelector("#board .square.legal-step");
      target.click();
    })()`);
    await browser.evaluate('document.getElementById("end-turn-btn").click()');
    await browser.waitFor('document.getElementById("status").textContent.includes("AI (Silver)")', 5000, "AI thinking state");
    await browser.evaluate('document.getElementById("new-game-btn").click()');
    await browser.waitFor('!document.getElementById("setup-panel").classList.contains("hidden")', 5000, "Clean reset to setup");

    // 6. Service Worker registration, atomic precache integrity, and cache-first WASM verification.
    const swSource = fs.readFileSync(path.join(ROOT_DIR, "sw.js"), "utf8");
    const cacheNameMatch = swSource.match(/const CACHE_NAME = ['"]([^'"]+)['"]/);
    assert.ok(cacheNameMatch, "sw.js should declare CACHE_NAME");
    const expectedCacheName = cacheNameMatch[1];

    await browser.goto(`${srv.baseUrl}/`);
    const swInfo = await browser.evaluate(`(async () => {
      const reg = await navigator.serviceWorker.ready;
      const cache = await caches.open(${JSON.stringify(expectedCacheName)});
      const chessEngineResp = await cache.match(new URL("chess/engine.js", location.href).href);
      const chessEngineText = chessEngineResp ? await chessEngineResp.text() : "";
      const glickoResp = await cache.match(new URL("glicko2.js", location.href).href);
      return {
        hasActive: Boolean(reg && reg.active),
        hasPieceNames: chessEngineText.includes("PIECE_NAMES"),
        hasGlicko: Boolean(glickoResp),
      };
    })()`);
    assert.equal(swInfo.hasActive, true, `Service Worker ${expectedCacheName} should activate cleanly`);
    assert.equal(swInfo.hasPieceNames, true, "Precached chess/engine.js should match current deploy");
    assert.equal(swInfo.hasGlicko, true, "Precached glicko2.js should be present in SW cache");

    // Populate Stockfish into engine cache via Download Offline AI or Chess visit, then verify cache-first reload.
    await browser.evaluate('document.getElementById("hub-offline-btn").click()');
    await browser.waitFor('document.getElementById("hub-offline-btn").disabled === true && document.getElementById("hub-offline-btn").textContent.includes("Ready")', 25000, "Offline AI precache");

    srv.resetCounts();
    await browser.goto(`${srv.baseUrl}/chess/`);
    await browser.evaluate('document.getElementById("new-game-btn").click()');
    await browser.evaluate('document.querySelector(\'[aria-label^="e2,"]\').click()');
    await browser.evaluate('document.querySelector(\'[aria-label^="e4,"]\').click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 20000, "Stockfish from cache");

    assert.equal(
      srv.requestCounts.get("/chess/engines/stockfish-19-lite-single.wasm") || 0,
      0,
      "Cached Stockfish WASM should be served cache-first without re-fetching from server"
    );

    // 7. Smoke-test Othello, Connect Four, Shogi, Go (ARIA rows, roving tabindex, coords, mobile overflow).
    await browser.goto(`${srv.baseUrl}/othello/`);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=row]").length'), 8);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=gridcell]").length'), 64);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [tabindex=\'0\']").length'), 1);
    await browser.evaluate('document.querySelector("#board .othello-sq.legal").click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 10000, "Othello AI reply");

    await browser.goto(`${srv.baseUrl}/connect-four/`);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=row]").length'), 6);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=gridcell]").length'), 42);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [tabindex=\'0\']").length'), 1);
    assert.equal(await browser.evaluate('Boolean(window.VaibhavBoardNav)'), true);
    await browser.evaluate('document.querySelector(\'#col-headers [data-col="3"]\').click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 10000, "Connect Four AI reply");

    await browser.goto(`${srv.baseUrl}/shogi/`);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=row]").length'), 9);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=gridcell]").length'), 81);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [tabindex=\'0\']").length'), 1);
    assert.equal(await browser.evaluate('document.querySelectorAll("#shogi-coords-top span").length'), 9);
    assert.equal(await browser.evaluate('document.querySelectorAll("#shogi-coords-right span").length'), 9);
    await browser.setViewport(375, 812, true);
    assert.equal(
      await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"),
      false,
      "Shogi with coordinates should have no horizontal overflow on mobile"
    );
    await browser.setViewport(1280, 820, false);
    await browser.evaluate(`(() => {
      const sqs = document.querySelectorAll("#board .shogi-sq");
      const pawn = Array.from(sqs).find((el) => (el.getAttribute("aria-label") || "").startsWith("7g,"));
      pawn.click();
      const dest = document.querySelector("#board .shogi-sq.legal-dest");
      dest.click();
    })()`);
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 10000, "Shogi AI reply");

    await browser.goto(`${srv.baseUrl}/go/`);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=row]").length'), 9);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [role=gridcell]").length'), 81);
    assert.equal(await browser.evaluate('document.querySelectorAll("#board [tabindex=\'0\']").length'), 1);
    assert.equal(await browser.evaluate('document.querySelectorAll("#go-coords-top span").length'), 9);
    assert.equal(await browser.evaluate('document.querySelectorAll("#go-coords-left span").length'), 9);
    await browser.evaluate('document.querySelector(\'[data-size="13"]\').click()');
    await browser.setViewport(375, 812, true);
    assert.equal(
      await browser.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth"),
      false,
      "Go 13x13 with coordinates should have no horizontal overflow on mobile"
    );
    await browser.setViewport(1280, 820, false);
    await browser.evaluate('document.querySelector(\'[data-size="9"]\').click()');
    await browser.evaluate('document.querySelector(\'[aria-label^="E5,"]\').click()');
    await browser.waitFor('document.getElementById("move-count").textContent === "2 moves"', 10000, "Go AI reply");

    // Verify Chess fallback worker, sounds.js, and pieces.js are precached in SW.
    const swAssetsOk = await browser.evaluate(`(async () => {
      const cache = await caches.open(${JSON.stringify(expectedCacheName)});
      const urls = ["../chess/fallback-worker.js", "../sounds.js", "../pieces.js"];
      const hits = await Promise.all(urls.map((u) => cache.match(new URL(u, location.href).href)));
      return hits.every(Boolean);
    })()`);
    assert.equal(swAssetsOk, true, "SW should precache fallback-worker.js, sounds.js, and pieces.js");

    // Verify Hub Appearance popover exposes 10 board themes, 3 sound packs, and all 8 games for piece themes.
    await browser.goto(`${srv.baseUrl}/`);
    await browser.evaluate('document.getElementById("header-prefs-btn").click()');
    const hubPopoverCheck = await browser.evaluate(`(() => {
      const pop = document.getElementById("header-prefs-popover");
      const boardCount = pop.querySelectorAll("[data-set-board-theme]").length;
      const soundCount = pop.querySelectorAll("[data-set-sound-pack]").length;
      const sel = pop.querySelector("#prefs-piece-game-select");
      const gameCount = sel ? sel.options.length : 0;
      return { visible: !pop.classList.contains("hidden"), boardCount, soundCount, gameCount };
    })()`);
    assert.equal(hubPopoverCheck.visible, true, "Appearance popover should open");
    assert.equal(hubPopoverCheck.boardCount, 10, "Should expose 10 board themes");
    assert.equal(hubPopoverCheck.soundCount, 3, "Should expose 3 sound packs");
    assert.equal(hubPopoverCheck.gameCount, 8, "Hub popover should let user pick piece themes for all 8 games");

    // Mobile 360x800 popover bounds check (zero clipping).
    await browser.setViewport(360, 800, true);
    const mobileRect = await browser.evaluate(`(() => {
      const r = document.getElementById("header-prefs-popover").getBoundingClientRect();
      return { left: r.left, right: r.right, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    })()`);
    assert.ok(mobileRect.left >= 0 && mobileRect.right <= 360, `Mobile popover out of bounds: ${JSON.stringify(mobileRect)}`);
    assert.equal(mobileRect.overflow, false, "Mobile hub with open popover should not overflow horizontally");
    await browser.setViewport(1280, 820, false);

    // Switch board theme to ocean & verify SVG mute icons + live theme reactivity across games.
    await browser.evaluate('window.VaibhavTheme.setBoardTheme("ocean")');
    for (const gamePath of ["chess", "arimaa", "draughts", "tic-tac-toe", "othello", "connect-four", "shogi", "go"]) {
      await browser.goto(`${srv.baseUrl}/${gamePath}/`);
      const check = await browser.evaluate(`(() => {
        const icon = document.getElementById("sound-icon");
        return {
          boardTheme: document.documentElement.dataset.boardTheme,
          hasSvgSound: Boolean(icon && icon.querySelector("svg")),
          hasEmojiSound: /[🔊🔇]/.test(icon ? icon.textContent : ""),
        };
      })()`);
      assert.equal(check.boardTheme, "ocean", `${gamePath} should apply ocean board theme`);
      assert.equal(check.hasSvgSound, true, `${gamePath} should render crisp SVG sound icon`);
      assert.equal(check.hasEmojiSound, false, `${gamePath} should not use emoji sound icon`);
    }

    // Verify Arimaa letter piece theme renders real letters live.
    await browser.goto(`${srv.baseUrl}/arimaa/`);
    await browser.evaluate('window.VaibhavPieces.setPieceTheme("arimaa", "letter")');
    const arimaaLetters = await browser.evaluate(`(() => {
      const b = document.getElementById("board");
      const glyphs = Array.from(b.querySelectorAll(".arimaa-letter-glyph")).map((el) => el.textContent.trim());
      return { theme: b.dataset.pieceTheme, count: glyphs.length, hasE: glyphs.includes("E"), hasR: glyphs.includes("R") };
    })()`);
    assert.equal(arimaaLetters.theme, "letter");
    assert.ok(arimaaLetters.count >= 16 && arimaaLetters.hasE && arimaaLetters.hasR, "Arimaa letter set should render E/R glyphs");

    // Verify Shogi 5-set switching (kanji2, letter, symbol) updates board live.
    await browser.goto(`${srv.baseUrl}/shogi/`);
    await browser.evaluate('window.VaibhavPieces.setPieceTheme("shogi", "kanji2")');
    assert.equal(await browser.evaluate('document.getElementById("board").dataset.pieceTheme'), "kanji2");
    assert.equal(await browser.evaluate('Boolean(document.querySelector(".koma.two-char"))'), true);
    await browser.evaluate('window.VaibhavPieces.setPieceTheme("shogi", "symbol")');
    assert.equal(await browser.evaluate('Boolean(document.querySelector(".koma-arrows-svg"))'), true);
    await browser.evaluate('window.VaibhavPieces.setPieceTheme("shogi", "letter")');
    assert.equal(await browser.evaluate('document.getElementById("board").dataset.pieceTheme'), "letter");

    // Reset preferences to defaults at end of check.
    await browser.evaluate('window.VaibhavTheme.setBoardTheme("brown"); window.VaibhavPieces.setPieceTheme("arimaa", "classic"); window.VaibhavPieces.setPieceTheme("shogi", "english");');

    assert.deepEqual(browser.getErrors(), [], `Expected zero browser errors, got: ${browser.getErrors().join("; ")}`);
  } catch (err) {
    const errs = browser.getErrors();
    if (errs.length > 0 && !String(err.message || "").includes("browser errors")) {
      err.message = `${err.message} | Browser errors: ${errs.join("; ")}`;
    }
    throw err;
  } finally {
    await browser.close();
    await srv.close();
  }
});
