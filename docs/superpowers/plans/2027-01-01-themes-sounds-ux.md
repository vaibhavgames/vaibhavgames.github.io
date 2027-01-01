# Richer Move Sounds, Board & Piece Themes (All 8 Games), and Lichess-Style UX Polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a tactile offline Web Audio sound engine with 3 packs, expand board themes to 10 palettes wired into all 8 games, add per-game piece theme selectors (including letter sets and alternate SVG/material styles) for all 8 games inside the header Appearance popover, unify SVG mute icons and modal replays, and keep all 43+ tests passing.

**Architecture:** Three clean shared browser/Node-compatible modules (`sounds.js`, `pieces.js`, and expanded `theme.js`) provide zero-dependency offline audio synthesis, piece rendering for all 8 games, and appearance state + popover UI. Every game stylesheet consumes unified `--board-*` CSS variables from `site.css`, every game script delegates audio and piece rendering to the shared modules and re-renders live on custom `vaibhav:piece-theme-change` / `vaibhav:board-theme-change` events, and `sw.js` precaches the new files.

**Tech Stack:** Vanilla HTML, CSS, JavaScript (ES2020+), Web Audio API, inline SVG, localStorage, Service Worker, Node.js built-in test runner (`node --test`), headless Chrome CDP E2E tests.

**Spec:** [2027-01-01-themes-sounds-ux-design.md](../specs/2027-01-01-themes-sounds-ux-design.md)

## Global Constraints

- Pure vanilla HTML, CSS, and JavaScript — no build steps, bundlers, npm dependencies, or external network/CDN assets.
- 100% offline-capable via `sw.js` (precache `sounds.js` and `pieces.js`; bump `CACHE_NAME` to `'vaibhav-games-v22'`).
- Preserve existing `localStorage` keys (`vaibhav_games_data_v1`, `vaibhav_games_ui_theme_v1`, `vaibhav_games_board_theme_v1`) and existing `VaibhavStorage`, `VaibhavTheme`, `VaibhavClock`, `VaibhavBoardDrag`, `VaibhavBoardNav`, and `VaibhavReplay` public APIs.
- Preserve `Storage.getPreferences("shogi").pieceSet === "english"` default.
- Do not modify any game rules, AI engines, WASM files, or Glicko-2 math.
- All 43 existing unit and browser E2E tests plus all new tests must pass (`node --test tests/*.test.js`).
- Header Appearance popover must fit cleanly inside `360px` mobile viewports (`max-width: min(304px, calc(100vw - 24px))`, `max-height: calc(100vh - 76px)`, scrollable) with zero horizontal clipping.
- Piece/mark animations must respect `@media (prefers-reduced-motion: reduce)`.

## Review Focus

1. **AudioContext unavailable or suspended** (Node tests, headless browsers, muted devices): `VaibhavSounds.play(...)` must no-op silently without throwing or logging errors, and resume suspended contexts safely on user gesture.
2. **Invalid or corrupted `localStorage` values** for sound pack, board theme, or piece themes: getters and setters must fall back to defaults without throwing or leaving invalid `data-*` attributes.
3. **Shogi dual-persistence edge cases** (`vaibhav_games_piece_themes_v1` empty while `Storage.getPreferences("shogi").pieceSet === "kanji"`, and `Storage.clearAllData()` resetting `vaibhav_games_data_v1` while `vaibhav_games_piece_themes_v1` stays intact): one-time migration must preserve `"kanji"`, and saving any of the 5 Shogi IDs must mirror cleanly without reverting to `"english"`.
4. **Legibility & contrast of `letter` and alternate piece sets across all 10 board themes** (including dark `obsidian`, bright `newspaper`, and Arimaa trap squares): pieces must maintain clear foreground/background contrast and never clip outside square bounds or overlap rank badges illegibly.
5. **Mobile popover overflow & accessibility** at `360×800` viewport: popover must remain inside viewport bounds, dismiss on `Escape`/outside click, trap no focus, and sync `aria-pressed` / `aria-expanded` across tabs.

---

### Task 1: Create Shared Sound Engine (`sounds.js`)

**Files:**
- Create: `sounds.js`
- Test: `tests/themes-sounds.test.js`

**Interfaces:**
- Consumes: `VaibhavStorage.isSoundEnabled()` (optional; defaults to `true` when missing)
- Produces: `window.VaibhavSounds` (and `module.exports` in Node):
  - `PACKS`: `[{ id: "standard", label: "Standard" }, { id: "wood", label: "Wood" }, { id: "minimal", label: "Minimal" }]`
  - `STORAGE_KEY`: `"vaibhav_games_sound_pack_v1"`
  - `getPack() -> "standard" | "wood" | "minimal"`
  - `setPack(packId) -> "standard" | "wood" | "minimal"` (persists, dispatches `vaibhav:sound-pack-change`)
  - `isEnabled() -> boolean`
  - `unlock() -> AudioContext | null`
  - `play(eventName, opts?) -> boolean` (returns `true` if synthesized, `false` if muted/no AudioContext)
  - Supported `eventName`: `"move" | "capture" | "castle" | "check" | "promote" | "drop" | "flip" | "step" | "trap" | "pass" | "select" | "illegal" | "win" | "loss" | "draw" | "resign"`
  - `opts`: `{ flips?: number, force?: boolean, pack?: string }` (`force: true` lets the Appearance popover play a preview chime on pack change even if muted)

- [ ] **Step 1: Write failing unit tests in `tests/themes-sounds.test.js`**
  Test that `VaibhavSounds.PACKS` has `standard`, `wood`, `minimal`; `setPack("invalid")` falls back to `"standard"`; `setPack("wood")` persists and is read by `getPack()`; `play("move")` returns `false` without throwing when `AudioContext` is absent; `play("capture")` returns `false` when `VaibhavStorage.setSoundEnabled(false)` (unless `{ force: true }` with a mock `AudioContext`); and a mock `AudioContext` receives oscillator/buffer-source nodes for `"move"`, `"capture"`, `"castle"`, `"check"`, `"promote"`, `"drop"`, `"flip"`, `"trap"`, `"pass"`, `"win"`, `"draw"`, `"resign"`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `node --test tests/themes-sounds.test.js`
  Expected: FAIL (`Cannot find module '../sounds.js'`).

- [ ] **Step 3: Implement `sounds.js`**
  Implement UMD wrapper (`window.VaibhavSounds` / `module.exports`). Synthesize crisp tactile Web Audio sounds using short filtered white-noise bursts + pitched resonant body envelopes tailored per pack (`standard`: Lichess-like crisp woody click/thud; `wood`: deeper resonant tap; `minimal`: clean soft tick). Handle `AudioContext` suspension, errors, and `localStorage` errors silently. Listen to cross-tab `storage` events for `STORAGE_KEY`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `node --test tests/themes-sounds.test.js`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add sounds.js tests/themes-sounds.test.js
  git commit -m "feat: add offline Web Audio sound engine with 3 selectable packs"
  ```

---

### Task 2: Create Shared Piece Theme Registry & Renderers (`pieces.js`)

**Files:**
- Create: `pieces.js`
- Test: `tests/themes-sounds.test.js` (append piece theme tests)

**Interfaces:**
- Consumes: `VaibhavStorage.getPreferences("shogi").pieceSet` (one-time migration only when `vaibhav_games_piece_themes_v1` lacks `"shogi"`)
- Produces: `window.VaibhavPieces` (and `module.exports` in Node):
  - `STORAGE_KEY`: `"vaibhav_games_piece_themes_v1"`
  - `SETS`: map keyed by all 8 game IDs:
    - `chess` (default `"cburnett"`): `cburnett`, `letter`, `merida`, `geometric`, `neo`, `outline`
    - `arimaa` (default `"classic"`): `classic`, `letter`, `minimal`, `bold`, `wooden`
    - `draughts` (default `"classic"`): `classic`, `flat`, `letter`, `wood`, `contrast`
    - `shogi` (default `"english"`): `english`, `kanji`, `kanji2`, `letter`, `symbol`
    - `othello` (default `"classic"`): `classic`, `flat`, `letter`, `wood`, `contrast`
    - `connect-four` (default `"classic"`): `classic`, `flat`, `letter`, `pattern`, `glass`
    - `go` (default `"classic"`): `classic`, `flat`, `letter`, `jade`, `contrast`
    - `tic-tac-toe` (default `"classic"`): `classic`, `letter`, `brush`, `neon`, `minimal`
  - `getSets(gameId) -> Array<{ id: string, label: string }>`
  - `getPieceTheme(gameId) -> string` (validates against `SETS[gameId]`, runs one-time Shogi migration from `VaibhavStorage`)
  - `setPieceTheme(gameId, themeId) -> string` (persists to `vaibhav_games_piece_themes_v1`, mirrors Shogi to `VaibhavStorage.savePreferences("shogi", { pieceSet })` when available, dispatches `vaibhav:piece-theme-change` with `{ gameId, themeId }`)
  - `renderChessPiece(color, type, themeId?) -> string` (SVG/HTML string)
  - `renderArimaaPiece(type, color, themeId?) -> string` (HTML/SVG for inside piece disc)
  - `renderDraughtsPiece(color, isKing, themeId?) -> string` (SVG/HTML string)
  - `renderShogiLabel(piece, themeId?) -> { main: string, sub: string, isIntl: boolean, arrows?: number[] }` (handles both `{ type, promoted, color }` and string tokens like `"+P"` / `"K"`)
  - `renderTicTacToeMark(mark, themeId?) -> string` (SVG/HTML string)
  - `getPreviewHtml(gameId, themeId) -> string` (compact thumbnail for the Appearance popover)

- [ ] **Step 1: Append failing tests to `tests/themes-sounds.test.js`**
  Assert:
  - All 8 game IDs exist in `VaibhavPieces.SETS`, each has `>= 5` options and includes `"letter"`.
  - Defaults match spec (`chess: "cburnett"`, `shogi: "english"`, others `"classic"`).
  - Invalid theme IDs fall back to default.
  - One-time Shogi migration preserves `"kanji"` from `VaibhavStorage` when `vaibhav_games_piece_themes_v1` has no `shogi` entry, and `setPieceTheme("shogi", "kanji2")` mirrors `"kanji2"` to `VaibhavStorage.getPreferences("shogi").pieceSet`.
  - `renderChessPiece`, `renderArimaaPiece`, `renderDraughtsPiece`, `renderShogiLabel`, `renderTicTacToeMark`, and `getPreviewHtml` return non-empty strings for every theme and every game, and `"letter"` themes contain the actual piece letters (`K`/`E`/`M`/`P`/`X`/`O`, etc.).

- [ ] **Step 2: Run tests to verify failure**
  Run: `node --test tests/themes-sounds.test.js`
  Expected: FAIL (`Cannot find module '../pieces.js'`).

- [ ] **Step 3: Implement `pieces.js`**
  Include crisp, immediately recognizable inline SVGs for all Chess sets (`cburnett` copied from existing `chess/script.js`, `merida` bold silhouette, `geometric` minimalist vector, `neo` rounded modern, `outline` thin line-art, `letter` bold framed typographic badges), Arimaa silhouettes + `letter` discs + `minimal`/`bold`/`wooden`, Draughts SVGs + `letter` `M`/`K` tokens, Shogi `english`/`kanji`/`kanji2`/`letter`/`symbol` (with directional move-hint dot/arrow geometry for `symbol`), Othello/Connect Four/Go previews, and Tic-Tac-Toe `classic`/`letter`/`brush`/`neon`/`minimal` SVG marks. Listen to cross-tab `storage` events.

- [ ] **Step 4: Run tests to verify pass**
  Run: `node --test tests/themes-sounds.test.js`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add pieces.js tests/themes-sounds.test.js
  git commit -m "feat: add piece theme registry and SVG/letter renderers for all 8 games"
  ```

---

### Task 3: Expand Board Themes, Appearance Popover, Shared CSS, Hub & Service Worker

**Files:**
- Modify: `theme.js`
- Modify: `site.css`
- Modify: `index.html`
- Modify: `sw.js`
- Test: `tests/themes-sounds.test.js`

**Interfaces:**
- Consumes: `VaibhavSounds` (optional), `VaibhavPieces` (optional)
- Produces:
  - `VaibhavTheme.BOARD_THEMES`: 10 palettes (`brown`, `green`, `blue`, `purple`, `slate`, `wood`, `maple`, `ocean`, `newspaper`, `obsidian`)
  - Dispatches `vaibhav:board-theme-change` with `{ boardTheme }` on `setBoardTheme(...)`
  - Shared CSS variables on `html[data-board-theme="..."]` for **all 8 games**: `--board-light`, `--board-dark`, `--board-border`, `--board-last-move`, `--board-selected`, `--board-legal-dot`, `--board-legal-ring`, `--board-trap-light`, `--board-trap-dark`, `--othello-cell`, `--othello-frame`, `--othello-border`, `--c4-frame-top`, `--c4-frame-bot`, `--c4-slot-rim`, `--shogi-board-top`, `--shogi-board-bot`, `--shogi-grid`, `--go-board-top`, `--go-board-bot`, `--go-grid`, `--ttt-cell`, `--ttt-line`
  - Shared `.sound-icon-svg` helper / consistent inline SVG markup for sound on/off button
  - Appearance popover in `.site-nav-inner` containing:
    - **Background** (`Dark` | `Light`)
    - **Sound** (`Standard` | `Wood` | `Minimal` — clicking plays a preview chime with `{ force: true }`)
    - **Board theme** (5×2 swatch grid — 10 palettes)
    - **Piece theme** (on game pages: that game's options with live mini previews; on hub: compact game selector pills/dropdown so the user can configure piece themes for **all 8 games**)
  - `sw.js`: `CACHE_NAME = 'vaibhav-games-v22'`, `PRECACHE_URLS` includes `'sounds.js'` and `'pieces.js'`

- [ ] **Step 1: Append failing tests to `tests/themes-sounds.test.js`**
  Assert:
  - `theme.js` defines all 10 board theme IDs (`brown`, `green`, `blue`, `purple`, `slate`, `wood`, `maple`, `ocean`, `newspaper`, `obsidian`).
  - `site.css` defines `html[data-board-theme="..."]` blocks for all 10 palettes and includes `--othello-cell`, `--c4-frame-top`, `--shogi-board-top`, `--go-board-top`, `--ttt-cell`.
  - `sw.js` precaches `'sounds.js'` and `'pieces.js'` and bumps `CACHE_NAME` to `'vaibhav-games-v22'`.

- [ ] **Step 2: Run tests to verify failure**
  Run: `node --test tests/themes-sounds.test.js`
  Expected: FAIL.

- [ ] **Step 3: Update `site.css`, `theme.js`, `index.html`, and `sw.js`**
  - In `site.css`: add the 10 cohesive board theme token blocks (with strong legibility in both dark & light UI modes), upgrade `.prefs-popover` styling (`width: min(304px, calc(100vw - 24px))`, `max-height: calc(100vh - 76px)`, `overflow-y: auto`), style `.board-swatch-grid` (5×2), `.piece-theme-grid`, `.piece-preview-chip`, `.prefs-game-select`, subtle Lichess-style piece pop-in animation (`@keyframes piece-pop` guarded by `@media (prefers-reduced-motion: no-preference)`), and smooth hover/focus transitions.
  - In `theme.js`: detect active game ID from `document.documentElement.dataset.game` or `window.location.pathname`; inject the upgraded Appearance popover safely even if `sounds.js`/`pieces.js` load after `theme.js` (refresh popover contents on `DOMContentLoaded`); re-sync on `storage` events and custom events.
  - In `index.html`: include `<script src="sounds.js" defer>` and `<script src="pieces.js" defer>`, enhance `.lobby-preview-board` to display a crisp sample chess position that responds live to both board theme and chess piece theme!
  - In `sw.js`: add `'sounds.js'` and `'pieces.js'` to `PRECACHE_URLS` and bump `CACHE_NAME` to `'vaibhav-games-v22'`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `node --test tests/themes-sounds.test.js tests/replay-storage.test.js`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add theme.js site.css index.html sw.js tests/themes-sounds.test.js
  git commit -m "feat: expand to 10 board themes and add piece/sound selectors to Appearance popover"
  ```

---

### Task 4: Integrate Sounds, Piece Themes & Board Themes into Chess, Arimaa, Draughts & Tic-Tac-Toe

**Files:**
- Modify: `chess/index.html`, `chess/script.js`, `chess/styles.css`
- Modify: `arimaa/index.html`, `arimaa/script.js`, `arimaa/styles.css`
- Modify: `draughts/index.html`, `draughts/script.js`, `draughts/styles.css`
- Modify: `tic-tac-toe/index.html`, `tic-tac-toe/script.js`, `tic-tac-toe/styles.css`

**Interfaces:**
- Consumes: `VaibhavSounds.play(...)`, `VaibhavPieces.renderChessPiece / renderArimaaPiece / renderDraughtsPiece / renderTicTacToeMark`, `VaibhavPieces.getPieceTheme(gameId)`, `vaibhav:piece-theme-change` event, shared `--board-*` / `--ttt-*` CSS variables.

- [ ] **Step 1: Add `../sounds.js` and `../pieces.js` (before `script.js`) and `data-game="<id>"` to `<html>` in all 4 `index.html` files**

- [ ] **Step 2: Wire `VaibhavSounds` and `VaibhavPieces` into `chess/script.js`, `arimaa/script.js`, `draughts/script.js`, and `tic-tac-toe/script.js`**
  - Chess: route `move`/`capture`/`castle`/`check`/`promote`/`win`/`draw`/`resign` via `VaibhavSounds.play(...)`; render board pieces, captured strips, and promotion modal via `VaibhavPieces.renderChessPiece(color, type)`; set `boardEl.dataset.pieceTheme`; re-render on `vaibhav:piece-theme-change`.
  - Arimaa: route `step`/`trap`/`win`/`loss`/`resign`/`pass` via `VaibhavSounds.play(...)`; render pieces (and captured/setup) via `VaibhavPieces.renderArimaaPiece(type, color)`; set `boardEl.dataset.pieceTheme`; re-render on `vaibhav:piece-theme-change`. Keep rank badge legible and cleanly positioned without obscuring `letter` glyphs.
  - Draughts: route `move`/`capture`/`promote`/`win`/`draw`/`resign` via `VaibhavSounds.play(...)`; render pieces via `VaibhavPieces.renderDraughtsPiece(color, isKing)`; set `boardEl.dataset.pieceTheme`; re-render on `vaibhav:piece-theme-change`.
  - Tic-Tac-Toe: route `move`/`win`/`draw`/`resign` via `VaibhavSounds.play(...)`; render X/O via `VaibhavPieces.renderTicTacToeMark(mark)`; set `boardEl.dataset.pieceTheme`; re-render on `vaibhav:piece-theme-change`.
  - Unlock audio on first pointer/key interaction via `VaibhavSounds.unlock()`.

- [ ] **Step 3: Update all 4 game `styles.css` files**
  - Clean up Arimaa's bulky `6px` border frame to match Chess/Draughts' crisp Lichess board framing, and wire trap squares to `--board-trap-light` / `--board-trap-dark`.
  - Wire Tic-Tac-Toe board cells/lines/hover to `--ttt-cell`, `--ttt-line`, `--board-light`, `--board-dark`.
  - Add clean styling for `data-piece-theme="letter"`, `"minimal"`, `"bold"`, `"wooden"`, `"flat"`, `"wood"`, `"contrast"`, `"brush"`, `"neon"`, `"geometric"`, `"neo"`, `"outline"`, and subtle `piece-pop` placement transition.

- [ ] **Step 4: Run unit tests for these 4 games**
  Run: `node --test tests/chess.test.js tests/arimaa.test.js tests/draughts.test.js tests/tic-tac-toe.test.js tests/themes-sounds.test.js`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add chess/ arimaa/ draughts/ tic-tac-toe/
  git commit -m "feat: add piece themes, tactile sounds, and board polish to Chess, Arimaa, Draughts, and Tic-Tac-Toe"
  ```

---

### Task 5: Integrate Sounds, Piece Themes, Board Themes & Unified SVG Mute Icons into Othello, Connect Four, Shogi & Go

**Files:**
- Modify: `othello/index.html`, `othello/script.js`, `othello/styles.css`
- Modify: `connect-four/index.html`, `connect-four/script.js`, `connect-four/styles.css`
- Modify: `shogi/index.html`, `shogi/script.js`, `shogi/styles.css`
- Modify: `go/index.html`, `go/script.js`, `go/styles.css`

**Interfaces:**
- Consumes: `VaibhavSounds.play(...)`, `VaibhavPieces.getPieceTheme(gameId)`, `VaibhavPieces.setPieceTheme("shogi", id)`, `VaibhavPieces.renderShogiLabel(piece, themeId)`, `vaibhav:piece-theme-change` event, shared `--othello-*`, `--c4-*`, `--shogi-*`, `--go-*` CSS variables.

- [ ] **Step 1: Add `../sounds.js`, `../pieces.js`, `data-game="<id>"`, and crisp SVG sound icon markup to all 4 `index.html` files**
  Replace emoji `🔊`/`🔇` in Othello, Connect Four, Shogi, and Go with the exact SVG speaker icon used in Chess/Arimaa/Draughts/Tic-Tac-Toe.

- [ ] **Step 2: Wire `VaibhavSounds`, `VaibhavPieces`, and unified SVG `syncSoundIcon()` into all 4 `script.js` files**
  - Othello: `VaibhavSounds.play("flip", { flips: rec.flips.length })`, `"pass"`, `"win"`, `"loss"`, `"draw"`, `"resign"`; set `boardEl.dataset.pieceTheme`; render `"B"` / `"W"` or contrast emblem when needed; re-render on `vaibhav:piece-theme-change`.
  - Connect Four: `VaibhavSounds.play("drop")`, `"win"`, `"loss"`, `"draw"`, `"resign"`; set `boardEl.dataset.pieceTheme`; render `"R"` / `"Y"` or pattern marks when needed; re-render on `vaibhav:piece-theme-change`.
  - Shogi: initialize `pieceSet` from `VaibhavPieces.getPieceTheme("shogi")` (which handles one-time migration from `Storage`); update both `VaibhavPieces.setPieceTheme("shogi", id)` and `Storage.savePreferences("shogi", { ..., pieceSet: id })` on change; support all 5 sets (`english`, `kanji`, `kanji2`, `letter`, `symbol`) via `VaibhavPieces.renderShogiLabel(...)` on both board squares and hand trays; keep in-page English/Kanji buttons synced accurately (`English` active on `english`, `Kanji` active on `kanji`/`kanji2`, neutral on `letter`/`symbol`); play `"move"`, `"capture"`, `"promote"`, `"drop"`, `"check"`, `"win"`, `"loss"`, `"draw"`, `"resign"`.
  - Go: `VaibhavSounds.play("move" / "capture" with count, "pass", "win", "loss", "draw", "resign")`; set `boardEl.dataset.pieceTheme`; render `"B"` / `"W"` diagram marker on `letter` theme; re-render on `vaibhav:piece-theme-change`.

- [ ] **Step 3: Update all 4 game `styles.css` files**
  - Replace hardcoded board colors with `--othello-*`, `--c4-*`, `--shogi-*`, and `--go-*` theme tokens.
  - Add crisp CSS for every piece theme (`flat`, `letter`, `wood`, `contrast`, `pattern`, `glass`, `jade`, `kanji2`, `symbol`, etc.).

- [ ] **Step 4: Run unit tests for these 4 games**
  Run: `node --test tests/othello.test.js tests/connect-four.test.js tests/shogi.test.js tests/go.test.js tests/themes-sounds.test.js`
  Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add othello/ connect-four/ shogi/ go/
  git commit -m "feat: add board/piece themes, tactile sounds, and SVG mute icons to Othello, Connect Four, Shogi, and Go"
  ```

---

### Task 6: Theme `history-ui.js` Replays, Fix Any Discovered Bugs, Add E2E Coverage & Verify Visually

**Files:**
- Modify: `history-ui.js`
- Modify: `site.css` (`.mini-*` board/piece theme variable updates)
- Modify: `tests/e2e.test.js`

- [ ] **Step 1: Update `history-ui.js` and `.mini-*` rules in `site.css`**
  - Update `.mini-othello-board`/`.mini-othello-sq`, `.mini-c4-board`, `.mini-shogi-sq`, `.mini-go-board`/`.mini-go-sq`, `.mini-ttt-cell`, and `.mini-sq.trap` to consume the shared CSS board-theme variables.
  - Update `renderBoardSnapshot` for Shogi to use `VaibhavPieces.renderShogiLabel(...)` (so `kanji`, `kanji2`, `letter`, `symbol`, and `english` all display accurately in history/replays), Chess/Arimaa/Draughts/Tic-Tac-Toe to respect active piece themes cleanly, and re-render open modal snapshots on `vaibhav:piece-theme-change` / `vaibhav:board-theme-change`.

- [ ] **Step 2: Add browser E2E checks in `tests/e2e.test.js`**
  Verify in headless Chrome:
  - Opening the header Appearance popover on the hub (`index.html`) shows Background, Sound pack (`Standard`/`Wood`/`Minimal`), 10 Board themes, and Piece theme selector for all 8 games.
  - Switching board theme to `ocean` updates `document.documentElement.dataset.boardTheme === "ocean"` and changes computed board colors on Othello, Connect Four, Shogi, Go, and Tic-Tac-Toe.
  - Switching Arimaa piece theme to `letter` renders letter tokens (`E`/`M`/`H`/`D`/`C`/`R`) with zero console errors.
  - Switching Shogi piece theme to `kanji2`, `letter`, and `symbol` updates both the live board and persists cleanly.
  - Mobile viewport (`360×800`) Appearance popover fits inside `[0, 360]` horizontally with zero clipping or overflow.
  - All 8 games render crisp `<svg>` icons inside `#sound-icon` (no emoji `🔊`/`🔇`).

- [ ] **Step 3: Run full test suite**
  Run: `node --test tests/*.test.js`
  Expected: PASS (all existing 43 tests + all new unit & E2E checks, 0 failures).

- [ ] **Step 4: Visually inspect rendered pages with headless Chrome screenshots (verify layout, legibility, letter pieces, board themes, mobile popover)**

- [ ] **Step 5: Commit**
  ```bash
  git add history-ui.js site.css tests/e2e.test.js
  git commit -m "feat: theme modal replays, polish UX, and add E2E tests for sounds and themes"
  ```
