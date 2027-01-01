# Design: Richer Move Sounds, Board & Piece Themes (All 8 Games), and Lichess-Style UX Polish

**Date:** 2027-01-01  
**Status:** Draft (pending user approval)

## Intent & Why

Make **vaibhavgames.github.io** feel tactile, customizable, and cohesive like Lichess—without breaking any existing rules, AI engines, saved data, offline caching, or tests.

Specifically:
1. Replace the thin oscillator beeps with crisp, physical, game-appropriate **move sounds** (plus selectable sound packs) across all 8 games.
2. Expand **board themes** and wire them across **all 8 games** (currently 5 games hardcode board colors and ignore the selector).
3. Add **per-game piece theme selectors** for **all 8 games**—including **letter-based** pieces, distinct SVG/symbol artwork sets, and visual finishes—surfaced right inside the header **Appearance** (gear) popover shown in the user's screenshot.
4. Fix inconsistencies and polish UX/UI smoothness (SVG mute icons everywhere, uniform board framing/transitions, mobile popover sizing, consistent visual feedback) while passing all existing and new tests.

## Goals

- **Rich offline Web Audio sound engine (`sounds.js`)**
  - Zero external audio files, 100% Web Audio API synthesis (filtered noise bursts, woody resonances, ceramic/slate stone clacks, disc drops, harmonic checks/wins).
  - Three selectable sound packs: `standard` (crisp Lichess-inspired default), `wood` (warm acoustic thuds/clacks), `minimal` (subtle soft ticks), persisted globally in `localStorage` (`vaibhav_games_sound_pack_v1`) and synced across tabs.
  - Distinct events per game: `move`, `capture`, `castle`, `check`, `promote`, `drop`, `flip` (Othello, pitched by flip count), `step` / `trap` (Arimaa), `pass`, `win`, `draw`, `loss` / `resign`, `illegal` / `select` (optional subtle click).
  - Keep existing global `Storage.isSoundEnabled()` / `Storage.setSoundEnabled()` sync and `#sound-toggle` button behavior intact.
  - Auto-unlock / resume `AudioContext` safely on first user gesture and never throw in headless browsers or restricted audio contexts.

- **Expanded board themes (`theme.js` + `site.css` + all 8 game stylesheets)**
  - Keep the existing 5 board themes (`brown`, `green`, `blue`, `purple`, `slate`) and add 5 classic Lichess-inspired palettes (**10 total**): `wood`, `maple`, `ocean`, `newspaper`, `obsidian`.
  - Define cohesive CSS custom properties per board theme (`--board-light`, `--board-dark`, `--board-border`, `--board-last-move`, `--board-selected`, `--board-legal-dot`, `--board-legal-ring`, `--board-solid`, `--board-solid-deep`, `--board-grid-line`, `--board-trap-light`, `--board-trap-dark`) so **every single game** transforms cleanly:
    - **Chess, Arimaa, Draughts**: checked squares via `--board-light` / `--board-dark` (plus theme-harmonized trap squares in Arimaa).
    - **Othello**: board felt/surface responds to the board theme (e.g. classic emerald tint on `green`, warm felt on `brown`/`wood`/`maple`, slate blue on `blue`/`ocean`, monochrome on `newspaper`/`obsidian`, etc.) via derived `--othello-cell` / `--othello-frame` variables per theme.
    - **Connect Four**: cabinet gradient responds via theme-derived `--c4-frame-top` / `--c4-frame-bot` / `--c4-slot-rim`.
    - **Shogi**: kaya board base and grid lines respond via `--shogi-board-top` / `--shogi-board-bot` / `--shogi-grid`.
    - **Go**: kaya/slate board surface and grid lines respond via `--go-board-top` / `--go-board-bot` / `--go-grid`.
    - **Tic-Tac-Toe**: grid card, lines, and hover states respond to `--board-light` / `--board-dark` / `--ttt-line` / `--ttt-cell`.

- **Per-game piece themes (`pieces.js` + `theme.js` + all 8 games)**
  - Shared `VaibhavPieces` registry defining selectable piece themes for **all 8 games**, persisted per game in `localStorage` (`vaibhav_games_piece_themes_v1`) and synchronized across tabs.
  - Every game includes at least **4–6 genuinely distinct options**, always including a **Letters / Text** option and distinct graphic/SVG/material options:
    1. **Chess** (`default: "cburnett"`):
       - `cburnett` — Classic Lichess-style Staunton SVGs (existing)
       - `letter` — Bold typographic **K / Q / R / B / N / P** letter badges (high legibility)
       - `merida` — Bold filled/weighted classic silhouette SVGs
       - `geometric` — Clean minimalist geometric vector icons (circle/crown/tower/mitre/chevron)
       - `neo` — Rounded modern vector chess pieces with crisp contrast strokes
       - `outline` — Crisp thin line-art vector pieces
    2. **Arimaa** (`default: "classic"`):
       - `classic` — Animal silhouette medallions with rank badges (existing)
       - `letter` — Bold **E / M / H / D / C / R** rank letter discs (with subtle rank dots/numerals)
       - `minimal` — Clean flat geometric animal badges without heavy glossy rims
       - `bold` — High-contrast thick-ringed tokens with oversized rank badge clarity
       - `wooden` — Warm carved wood-tone Gold vs dark-walnut Silver discs
    3. **Draughts** (`default: "classic"`):
       - `classic` — Grooved 3D discs with gold crown for kings (existing)
       - `flat` — Crisp flat Lichess/Lidraughts minimalist discs
       - `letter` — **M / K** typographic tokens for Man / King
       - `wood` — Turned wood light/dark checkers with carved rings
       - `contrast` — High-contrast red/ivory or electric cyan/gold rings for quick scanning
    4. **Shogi** (`default: "english"` — preserves existing test expectation):
       - `english` — International letter/symbol pentagonal koma (`K`, `R`, `B`, `G`, `S`, `N`, `L`, `P` with promoted `+` cues)
       - `kanji` — Traditional single/double Kanji koma (`玉/王`, `飛`, `角`, `金`, `銀`, `桂`, `香`, `歩` + red promoted glyphs)
       - `kanji2` — Traditional bold 2-character Kanji inscriptions (e.g. `玉将`, `飛車`, `角行`, `金将`, `銀将`, `桂馬`, `香車`, `歩兵`)
       - `letter` — Minimal flat square letter tiles (`K/R/B/G/S/N/L/P`) without wood bevels
       - `symbol` — Geometric directional-dot movement-hint international koma (inspired by Dōbutsu/modern Westernized Shogi sets showing legal move arrows/dots)
    5. **Othello** (`default: "classic"`):
       - `classic` — Glossy black & ivory discs (existing)
       - `flat` — Minimal matte vector discs
       - `letter` — Bold **B / W** disc markers
       - `wood` — Natural ebony & maple wood-grain discs
       - `contrast` — High-contrast ringed discs with distinct inner emblem/pattern for accessibility
    6. **Connect Four** (`default: "classic"`):
       - `classic` — Glossy red & yellow discs (existing)
       - `flat` — Minimal flat matte coins
       - `letter` — Bold **R / Y** coins (great for colorblind play)
       - `pattern` — Textured pattern discs (star/cross/rings) for accessibility
       - `glass` — Crisp translucent sheen discs
    7. **Go** (`default: "classic"`):
       - `classic` — Slate & shell glossy stones (existing)
       - `flat` — Matte vector circles (minimalist diagram style)
       - `letter` — Crisp **B / W** (or numbered/symbol) diagram stones
       - `jade` — Dark jade & warm ivory stone finish
       - `contrast` — Thick high-contrast rimmed stones
    8. **Tic-Tac-Toe** (`default: "classic"`):
       - `classic` — Crisp geometric X & O (existing)
       - `letter` — Bold serif/display **X / O** typography
       - `brush` — Expressive hand-drawn brushstroke SVG marks
       - `neon` — Clean high-contrast glowing vector rings/crosses
       - `minimal` — Ultra-thin hairline architectural marks
  - **Live instant switching**: changing piece theme, board theme, or sound pack immediately updates the active board, captured-piece strips, hand trays (Shogi), promotion modal (Chess), and hub preview—with zero page reload and zero disruption to an active game.
  - **Shogi compatibility**: keep Shogi's existing in-page English/Kanji quick toggle buttons synced with the shared `pieceSet` preference (`"english"` ↔ `"kanji"`, plus `"kanji2"`, `"letter"`, `"symbol"`). Existing `Storage.getPreferences("shogi").pieceSet` defaults to `"english"` so all existing tests stay green.

- **Header Appearance Popover (`theme.js` + `site.css`)**
  - Match Lichess's clean, compact gear popover design:
    - **Background**: `Dark` | `Light`
    - **Sound pack**: `Standard` | `Wood` | `Minimal` (plus a small test-chime button on select)
    - **Board theme**: 5×2 compact swatch grid (10 themes) with live dual-tone preview
    - **Piece theme**:
      - On any of the 8 game pages: shows that game's piece theme chips/grid with **mini live piece previews** (e.g., Knight/King, Elephant/Letter, Koma, Stone, Disc, X/O).
      - On the hub (`index.html`): lets the user switch between game tabs/dropdown inside the popover or pick piece themes for **all 8 games** directly (so "piece theme choice for all games" works on the hub too!).
  - Responsive sizing: stays comfortably inside `360px` mobile viewports (`max-width: min(300px, calc(100vw - 24px))`, `max-height: calc(100vh - 76px)`, smooth scrolling if needed), clean focus ring, Escape/outside-click dismiss, proper `aria-expanded` / `aria-pressed` states.

- **Bug Fixes, Consistency & Lichess-style UI/UX Smoothness**
  - Replace emoji `🔊`/`🔇` mute icons in **Othello, Connect Four, Shogi, and Go** with the exact crisp SVG speaker icon used in Chess, Arimaa, Draughts, and Tic-Tac-Toe.
  - Unify subtle board/piece motion and tactile feedback: crisp move pop-in (`@keyframes`, respecting `prefers-reduced-motion: reduce`), subtle last-move/selected highlight transitions, clean hover states, uniform board border/shadow framing (align Arimaa's bulky `6px` border with the cleaner Lichess frameless look or tight crisp hairline frame).
  - Fix any sound trigger gaps (e.g., ensure undo/pass/resign/win/draw/capture/promotion play appropriate sounds consistently across all 8 games, and ensure AI moves never silently skip sound or double-fire).
  - Ensure `sw.js` precaches `sounds.js` and `pieces.js` and bumps `CACHE_NAME` (`vaibhav-games-v22`) so offline PWA users get everything cleanly on update.
  - Fix minor CSS/accessibility issues spotted during implementation (e.g., `color-scheme`, contrast on light theme board swatches/coordinates, tabular-nums on scores/clocks, `aria-label` clarity on Appearance controls).

## Non-Goals

- Changing any game rules, AI algorithms, WASM engines, or Glicko-2 math.
- Adding build steps, bundlers, npm dependencies, or external CDN/network fetches.
- Recording or shipping large MP3/OGG/PNG asset libraries.
- Breaking existing `localStorage` keys (`vaibhav_games_data_v1`, `vaibhav_games_ui_theme_v1`, `vaibhav_games_board_theme_v1`).

## Anti-Goals (Would count as failure even if it technically works)

- Any regression in the **43/43** existing unit or browser E2E tests.
- Pieces becoming unreadable, clipping out of squares, or failing contrast on any of the 10 board themes (especially `letter` themes on dark/light squares and Arimaa trap squares).
- Header popover clipping off-screen on mobile viewports (360–420px wide).
- Audio errors crashing gameplay or spamming console warnings when `AudioContext` is blocked/unavailable.

## Constraints

- Pure vanilla HTML, CSS, and JavaScript (no build step, GitHub Pages static hosting).
- Must stay 100% offline-capable via `sw.js`.
- Keep existing `VaibhavStorage`, `VaibhavTheme`, `VaibhavClock`, `VaibhavBoardDrag`, `VaibhavBoardNav`, and `VaibhavReplay` public interfaces backwards-compatible.
- All `tests/*.test.js` including `tests/e2e.test.js` must pass.

## Approaches Considered

1. **Shared local modules (`sounds.js` + `pieces.js` + expanded `theme.js`) — CHOSEN**
   - Small, zero-dependency, 100% offline modules cached by `sw.js`.
   - Removes duplicated sound synthesis from 8 files, powers genuine letter/SVG/material piece sets across all 8 games, and exposes everything uniformly in the header Appearance popover.
2. **External SVG/MP3 asset packs**
   - Adds dozens/hundreds of files and megabytes to offline precache, requires licensing audits, and lacks assets for Arimaa/Othello/Connect Four/Tic-Tac-Toe. Rejected.
3. **CSS-only palette overrides inside existing files**
   - Cannot deliver true letter pieces or alternate SVG artwork sets, and keeps duplicated basic oscillator beeps. Rejected.

## Architecture & File Changes

### New Files
- `sounds.js` — `window.VaibhavSounds`:
  - Web Audio synthesizer with noise-buffer helper, resonant body filter, pitch envelopes, and gain ramping.
  - Packs: `standard`, `wood`, `minimal`.
  - Methods: `play(eventName, opts)`, `setPack(packId)`, `getPack()`, `isEnabled()`, `unlock()`, `PACKS`.
  - Checks `VaibhavStorage.isSoundEnabled()` (with safe fallback) so mute state always stays globally synchronized.
- `pieces.js` — `window.VaibhavPieces`:
  - Registry of piece themes for all 8 game IDs (`chess`, `arimaa`, `draughts`, `shogi`, `othello`, `connect-four`, `go`, `tic-tac-toe`).
  - Helpers: `getSets(gameId)`, `getPieceTheme(gameId)`, `setPieceTheme(gameId, themeId)`, `renderChessPiece(color, type, themeId)`, `renderArimaaPiece(type, color, themeId)`, `renderDraughtsPiece(color, isKing, themeId)`, `renderShogiLabel(piece, themeId)`, `renderTicTacToeMark(mark, themeId)`, `getPreviewHtml(gameId, themeId)`.
  - Dispatches a custom DOM event `vaibhav:piece-theme-change` (and `vaibhav:board-theme-change` from `theme.js`) so active game pages re-render live without polling.

### Modified Shared Files
- `theme.js`:
  - Expand `BOARD_THEMES` to 10 palettes.
  - Upgrade the header Appearance popover to include Background, Sound pack (with test sound button), 10-swatch Board theme grid, and Piece theme selector (current game on game pages; compact 8-game picker on the hub).
  - Add `data-game` detection (from `window.location.pathname` or explicit attribute) so the popover automatically knows which game's piece sets to display without fragile DOM hacks.
  - Add safe keyboard/escape/outside-click handling and live sync across tabs via `storage` event.
- `site.css`:
  - Add CSS tokens for all 10 board themes (including derived tokens for Othello, Connect Four, Shogi, Go, Tic-Tac-Toe, and Arimaa trap squares).
  - Style the upgraded compact Appearance popover (responsive mobile fit, crisp preview chips, sound pack segmented buttons).
  - Standardize subtle piece/mark placement animation (`@media (prefers-reduced-motion: no-preference)`) and focus states.
- `sw.js`:
  - Add `'sounds.js'` and `'pieces.js'` to `PRECACHE_URLS`.
  - Bump `CACHE_NAME` to `'vaibhav-games-v22'`.
- `index.html`:
  - Load `sounds.js` and `pieces.js`, update the mini preview board to reflect the active chess piece/board theme nicely, and polish lobby spacing/hover transitions subtly.

### Modified Game Files (All 8 Games)
- Each `<game>/index.html`: include `<script src="../sounds.js">` and `<script src="../pieces.js">`, and replace emoji sound icons in Othello, Connect Four, Shogi, and Go with the unified SVG speaker icon.
- Each `<game>/styles.css`: consume the shared CSS board-theme variables and style each game's piece themes cleanly (e.g., letter badges, flat tokens, wood grain, pattern discs, outline/geometric/brush marks, high-contrast rings).
- Each `<game>/script.js`:
  - Route all move/capture/check/castle/promote/drop/pass/win/draw/resign sounds through `VaibhavSounds.play(...)` (keeping existing safe fallback if missing).
  - Use `VaibhavPieces` for rendering pieces, captured strips, promotion pickers, and Shogi hand trays.
  - Listen for `vaibhav:piece-theme-change` and re-render immediately.
  - In `shogi/script.js`: keep `pieceSet` synced cleanly with `VaibhavPieces` and `Storage.savePreferences("shogi", ...)` (defaulting to `"english"`).
  - In `othello`, `connect-four`, `shogi`, `go`: unify `syncSoundIcon()` to use the same crisp SVG markup as the other 4 games.

- **Modified `history-ui.js` (builder check call — included for consistency):**
  - Update `renderBoardSnapshot` and `.mini-*` CSS rules in `site.css` to consume the shared board-theme CSS variables and `VaibhavPieces` (keeping Chess/Shogi/Draughts/Arimaa/Othello/Connect Four/Go/Tic-Tac-Toe modal previews & replays aligned with active board and piece themes, including all 5 Shogi piece sets), and re-render open modal snapshots on `vaibhav:piece-theme-change` / `vaibhav:board-theme-change`.
- **Shogi persistence & migration (builder check call — single source of truth):**
  - `vaibhav_games_piece_themes_v1` is the canonical store for all 8 games' piece themes.
  - On first read when `vaibhav_games_piece_themes_v1` has no `shogi` key yet, migrate from `Storage.getPreferences("shogi").pieceSet` if it is a valid Shogi theme ID (e.g. preserving existing users' `"kanji"` choice).
  - Changing Shogi's piece theme via either the gear popover or the in-page quick toggle updates `vaibhav_games_piece_themes_v1` AND mirrors the exact 5-value ID to `Storage.savePreferences("shogi", { pieceSet })`.
  - `Storage` default remains `"english"` (preserving `tests/replay-storage.test.js` assertion). On `Storage.clearAllData()`, `vaibhav_games_piece_themes_v1` keeps the user's UI appearance preferences (same as `vaibhav_games_ui_theme_v1` and `vaibhav_games_board_theme_v1`), while `shogi/script.js` falls back cleanly to `VaibhavPieces.getPieceTheme("shogi")`.

### Verification Plan
- Add targeted tests in `tests/replay-storage.test.js` (or new `tests/themes-sounds.test.js`) covering:
  - `VaibhavPieces` returns valid themes and render output for all 8 games (including letter sets and defaults).
  - `VaibhavTheme` exposes 10 board themes and handles invalid values safely.
  - `VaibhavSounds` handles missing `AudioContext` gracefully and respects mute state & pack selection.
  - `sw.js` precaches `sounds.js` and `pieces.js`.
- Extend `tests/e2e.test.js` (or verify via headless Chrome) that:
  - All 8 games load with zero console errors.
  - Opening the header Appearance popover on desktop & mobile (360×800) shows Background, Sound pack, 10 Board themes, and Piece themes with no horizontal overflow or clipping.
  - Switching board themes and piece themes updates the live DOM immediately on Chess, Arimaa (including `letter` mode!), Shogi (`english`/`kanji`/`kanji2`/`letter`/`symbol`), and the other games.
  - All 43+ unit & E2E tests pass.
- Visually inspect key screenshots via headless browser / Chromium if helpful (hub, Chess, Arimaa letters, Shogi kanji/symbol, Othello/Connect Four/Go/Tic-Tac-Toe themed).

## Left to the Builder

- Exact SVG path geometry for alternate piece sets (`merida`, `geometric`, `neo`, `outline`, `brush`, `symbol`, etc.) as long as each silhouette is immediately recognizable, balanced in its viewBox, crisp at small and large sizes, and accessible against every board theme.
- Exact Web Audio synthesis filter cutoffs, frequencies, and envelopes for `standard`, `wood`, and `minimal` sound packs, tuned to feel crisp and pleasant without harsh clipping or distortion.
- Small visual polish tweaks discovered while checking each game in desktop and mobile viewports.
