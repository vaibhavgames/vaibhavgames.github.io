# Vaibhav Games

A lightweight, zero-dependency browser arcade of classic strategy board games built with vanilla HTML, CSS, and JavaScript, hosted on GitHub Pages at [vaibhavgames.github.io](https://vaibhavgames.github.io/).

## Android App

- **Latest Release (v1.0.0):** [Download APK from GitHub Releases](https://github.com/vaibhavgames/Vaibhav-Games-Android-App/releases/latest)
- **Source Code:** [vaibhavgames/Vaibhav-Games-Android-App](https://github.com/vaibhavgames/Vaibhav-Games-Android-App)

## Games

### [Arimaa](arimaa/)
4-step tactical strategy on an 8×8 trap board.
- **Modes:** vs AI (`Levels 1–8`, powered by `bot_sharp` WebAssembly with JS fallback) or local 2-player pass-and-play
- **Side selection & setup:** Play as Gold (1st) or Silver (2nd) with interactive piece-swap setup, Standard preset, or Randomize
- **Full rules:** Piece rank hierarchy (Elephant > Camel > Horse > Dog > Cat > Rabbit), up to 4 steps per turn, push/pull mechanics, freezing, trap captures (`c3`, `f3`, `c6`, `f6`), turn log, step undo, board flip, and toggleable sound effects

### [Chess](chess/)
Standard 8×8 chess with full ruleset support.
- **Modes:** vs AI (`Levels 1–8`, powered by Stockfish 19 Lite NNUE WebAssembly with JS fallback) or local 2-player
- **Side selection:** Play as White or Black
- **Features:** Legal move hints, castling, en passant, pawn promotion dialog, captured pieces display, move history, undo, board flip, and toggleable sound effects

### [Draughts](draughts/)
Classic International (10×10) draughts.
- **Ruleset:** International 10×10 (20 pieces/side, flying kings, backward man captures, majority capture)
- **Modes:** vs AI (`Levels 1–8`, powered by Scan 3.1 WASM with JS fallback) or local 2-player
- **Features:** Mandatory capture & multi-jump step-by-step guidance, drag-and-drop or click-to-move, PDN square numbering, captured pieces display, move history, undo, board flip, and toggleable sound effects

### [Tic-Tac-Toe](tic-tac-toe/)
Fast 3×3 strategy game.
- **Modes:** vs AI (`Levels 1–8`, up to Unbeatable optimal Minimax) or local 2-player
- **Side selection:** Play as `X` (First) or `O` (Second)
- **Features:** Live scoreboard (Player X, Draws, Player O/AI), round reset, score reset, and toggleable sound effects

### [Othello](othello/)
Classic 8×8 Reversi strategy game.
- **Modes:** vs AI (`Levels 1–8`, Alpha-Beta with mobility/corner heuristics and exact endgame solver) or local 2-player
- **Side selection:** Play as Black (1st) or White (2nd)
- **Features:** Legal move indicators with flip counts, forced-pass handling, match clocks, transcript export, move history, undo, and step-by-step replay

### [Connect Four](connect-four/)
Fast 7×6 gravity alignment game.
- **Modes:** vs AI (`Levels 1–8`, BigInt bitboard Alpha-Beta solver with transposition table) or local 2-player
- **Side selection:** Play as Red (1st) or Yellow (2nd)
- **Features:** Column drop previews, keyboard shortcuts (`1–7`), winning-4 highlight, match clocks, move replay, and log export

### [Shogi](shogi/)
Traditional 9×9 Japanese Chess with full ruleset support.
- **Modes:** vs AI (`Levels 1–8`, Alpha-Beta with material, promotion, and hand-piece evaluation) or local 2-player
- **Side selection:** Play as Sente (1st) or Gote (2nd)
- **Features:** Interactive piece drops (komadai), optional & mandatory promotions, nifu, dead-end drop bans, uchifuzume, SFEN/USI export, match clocks, board flip, and replay

### [Go](go/)
Classic Baduk / Weiqi on 9×9 and 13×13 boards.
- **Modes:** vs AI (`Levels 1–8`, heuristic + Monte Carlo playout engine) or local 2-player
- **Side selection:** Play as Black (1st) or White (2nd), komi `6.5`
- **Features:** Group captures, suicide prevention, simple ko rule, double-pass area scoring with dead-group toggling, SGF export, match clocks, and replay

## Project Structure

```text
.
├── index.html          # Browser Arcade hub page
├── 404.html            # Custom GitHub Pages 404 page
├── site.css            # Shared layout, theme, and navigation styles
├── sw.js               # Service worker (offline shell & WASM caching)
├── pwa.js              # Offline engine caching & SW helper
├── theme.js            # Dark/light UI & board theme manager
├── clock.js            # Shared match clock & increment timer
├── board-drag.js       # Unified mouse/touch pointer drag helper
├── board-nav.js        # Shared move navigation keyboard/button helper
├── glicko2.js          # Lichess-style Glicko-2 rating engine
├── storage.js          # Local stats, ratings, history & backup storage
├── replay.js           # Replay timeline builders & PGN/PDN/SFEN/SGF exports
├── history-ui.js       # Hub stats/history modal & inline replay UI
├── manifest.webmanifest
├── robots.txt
├── sitemap.xml
├── icons/              # App icons & maskable/touch variants
├── arimaa/             # Arimaa UI, engine, worker & bot_sharp WASM
├── chess/              # Chess UI, engine & Stockfish 19 Lite WASM
├── draughts/           # Draughts 10×10 UI, engine, worker & Scan 3.1 WASM
├── tic-tac-toe/        # Tic-Tac-Toe UI and Minimax AI
├── othello/            # Othello game UI and engine
├── connect-four/       # Connect Four game UI and bitboard solver
├── shogi/              # Shogi game UI and engine
├── go/                 # Go (9x9 & 13x13) game UI and MCTS engine
├── tests/              # Zero-dependency Node unit & Chrome E2E tests
├── LICENSE
└── README.md
```

## Running Locally

No build step or package installation is required. Clone the repository and open `index.html` in a browser, or serve the root directory with any static HTTP server:

```bash
git clone https://github.com/vaibhavgames/vaibhavgames.github.io.git
cd vaibhavgames.github.io
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Testing

Run the zero-dependency engine, replay, and storage unit tests with Node.js:

```bash
node --test tests/*.test.js
```

## License

This project is licensed under the [MIT License](LICENSE).
