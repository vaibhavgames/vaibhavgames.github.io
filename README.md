# Vaibhav Games

A lightweight, zero-dependency browser arcade of classic strategy board games built with vanilla HTML, CSS, and JavaScript, hosted on GitHub Pages at [vaibhavgames.github.io](https://vaibhavgames.github.io/).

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
Classic English (8×8) and International (10×10) draughts.
- **Rulesets:** English 8×8 (12 pieces/side, single-step kings) and International 10×10 (20 pieces/side, flying kings, backward man captures, majority capture)
- **Modes:** vs AI (`Levels 1–8`, powered by Marcher NNUE WASM for 8×8 and Scan 3.1 WASM for 10×10, with JS fallback) or local 2-player
- **Features:** Mandatory capture & multi-jump step-by-step guidance, drag-and-drop or click-to-move, PDN square numbering, captured pieces display, move history, undo, board flip, and toggleable sound effects

### [Tic-Tac-Toe](tic-tac-toe/)
Fast 3×3 strategy game.
- **Modes:** vs AI (`Levels 1–8`, up to Unbeatable optimal Minimax) or local 2-player
- **Side selection:** Play as `X` (First) or `O` (Second)
- **Features:** Live scoreboard (Player X, Draws, Player O/AI), round reset, score reset, and toggleable sound effects

## Project Structure

```text
.
├── index.html          # Browser Arcade hub page
├── site.css            # Shared layout, theme, and navigation styles
├── arimaa/             # Arimaa game UI and engine
│   ├── index.html
│   ├── styles.css
│   ├── engine.js
│   └── script.js
├── chess/              # Chess game UI and engine
│   ├── index.html
│   ├── styles.css
│   ├── engine.js
│   └── script.js
├── draughts/           # Draughts game UI and engine
│   ├── index.html
│   ├── styles.css
│   ├── engine.js
│   └── script.js
├── tic-tac-toe/        # Tic-Tac-Toe game UI and logic
│   ├── index.html
│   ├── styles.css
│   └── script.js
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
