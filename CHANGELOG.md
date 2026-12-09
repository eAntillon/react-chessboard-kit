# Changelog

## 2.0.0

### Added
- `AnalysisBoard`, `useAnalysis`, `MoveList` and `GameTree`: move tree with variations, comments, NAGs, promote/delete lines, PGN import/export including lichess `[%cal]` / `[%csl]` shapes.
- Arrows and circles on the board (right-click / right-drag, modifier keys for colors), controlled or uncontrolled.
- Built-in rules engine (no dependencies), verified with perft: Standard, Chess960 (X-FEN / Shredder-FEN), King of the Hill, Three-check, Antichess, Horde, Racing Kings. `chess960Fen(n)` and `randomChess960Fen()`.
- Voice control with the Web Speech API (`useVoiceControl`, `parseVoiceCommand`): Spanish and English moves and commands, on-device recognition required by default, spoken move and position descriptions.
- Accessibility: ARIA grid, keyboard play, live announcements (English/Spanish), accessible promotion dialog, reduced-motion support.
- Props: `position`, `variant`, `allowMoves`, `playerColor`, `lastMove`, `shapes`, `onShapesChange`, `drawable`, `squareStyles`, `renderPiece`, `animationDuration`, `locale`, `boardWidth`, `className`, `style`. `highlightMoves` now works.
- `onMove` returns `san`, `uci`, `fen`, `piece`, `captured` and `color`.
- CommonJS build, `"use client"` directive, SSR support, React 19 support.

### Fixed
- React DOM was bundled inside the package (774 kB file); React is now always external and the package has no runtime dependencies.
- `react`/`react-dom` were listed as dependencies (which installed a second React inside the package); React is now only a peer dependency (`^18 || ^19`).
- `main` pointed to a file that did not exist and the `./dist/style.css` export was wrong.
- The board had a fixed 400 px size; it is now responsive.
- Dragging did not work on touch screens.
- Global CSS classes (`.p`, `.b`, `.board`, ...) and global element ids leaked into the host page; two boards on one page interfered.
- A `<style>` tag was appended to `<head>` on every move.
- Legal moves were not recalculated when the position changed while a piece was selected.
- The README example mutated React state.

### Breaking
- Import the stylesheet explicitly: `import "react-chessboard-kit/style.css"`.
- CSS class names now use the `rck-` prefix.
- `chess.js` is no longer used or installed.

## 1.0.6
- Last version of the original implementation (July 2024).
