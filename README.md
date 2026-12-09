# React Chessboard Kit

Accessible React chessboard and **analysis board** with **chess variants** and **on-device voice control**.
Zero runtime dependencies (only `react` as a peer), ~25 kB gzipped.

[Live demo](https://react-chessboard-kit.netlify.app/) · [Changelog](./CHANGELOG.md)

## Features

- **Analysis board**: move tree with variations, comments, NAGs, navigation, promote/delete lines, PGN import/export (lichess-compatible `[%cal]`/`[%csl]` arrows and circles).
- **Arrows and circles**: right-click or right-drag (Shift = red, Alt = blue, Shift+Alt = yellow), controlled or uncontrolled.
- **Variants** with a built-in rules engine verified with perft: Standard, Chess960, King of the Hill, Three-check, Antichess, Horde, Racing Kings.
- **Accessible**: ARIA grid, roving focus, full keyboard play, screen-reader announcements in English and Spanish, respects `prefers-reduced-motion`.
- **Voice control (local)**: speak moves and commands in Spanish or English through the browser's Web Speech API. By default it only runs when the browser processes speech **on the device**.
- **Responsive**: fills its container (always square), works with touch (drag or tap).
- Drag and drop or click to move, promotion picker, last move and check highlights, animations, 7 themes, custom pieces, custom square styles.
- Works with React 18 and 19, ESM and CommonJS, and server rendering; the bundle starts with `"use client"` for React Server Components.

## Installation

```bash
npm install react-chessboard-kit
```

Import the stylesheet once (for example in your app entry):

```ts
import "react-chessboard-kit/style.css";
```

## Quick start

The board is **controlled**: it calls `onMove` with a legal move and you update `position`.

```tsx
import { useState } from "react";
import { Chessboard, STANDARD_FEN } from "react-chessboard-kit";
import "react-chessboard-kit/style.css";

export function Game() {
  const [fen, setFen] = useState(STANDARD_FEN);
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  return (
    <div style={{ maxWidth: 480 }}>
      <Chessboard
        position={fen}
        lastMove={lastMove}
        onMove={(move) => {
          setFen(move.fen); // FEN after the move
          setLastMove([move.from, move.to]);
          console.log(move.san, move.uci);
        }}
      />
    </div>
  );
}
```

No other chess library is needed. If you already use `chess.js`, `onMove` also gives `from`, `to` and `promotion`.

## Analysis board

```tsx
import { AnalysisBoard } from "react-chessboard-kit";

<AnalysisBoard locale="es" voice initialPgn={pgn} />;
```

Playing a different move from an earlier position creates a variation. Arrows you draw are saved per position and exported in the PGN.
Keyboard: ← → move through the game, ↑ / Home go to the start, ↓ / End to the end, `f` flips the board.

To build your own layout, use the hook and the pieces separately:

```tsx
import { Chessboard, MoveList, useAnalysis } from "react-chessboard-kit";

function MyAnalysis() {
  const analysis = useAnalysis({ variant: "chess960", fen: myStartFen });
  return (
    <>
      <Chessboard
        position={analysis.fen}
        variant={analysis.variant}
        lastMove={analysis.lastMove}
        shapes={analysis.current.shapes ?? []}
        onShapesChange={(shapes) => analysis.setShapes(shapes)}
        onMove={(m) => analysis.play(m)}
      />
      <MoveList tree={analysis.tree} currentId={analysis.current.id} onSelect={analysis.goTo} version={analysis.version} />
      <button onClick={() => navigator.clipboard.writeText(analysis.toPgn())}>Copy PGN</button>
    </>
  );
}
```

`useAnalysis()` returns `fen`, `position`, `outcome`, `current`, `path`, `tree` and the actions `play`, `back`, `forward`, `first`, `last`, `goTo`, `promote`, `makeMainline`, `deleteNode`, `setShapes`, `setComment`, `setNags`, `loadPgn`, `loadFen`, `reset` and `toPgn`.

## Variants

| `variant` | Rules |
| --- | --- |
| `standard` | Normal chess |
| `chess960` | Fischer Random. Castle by moving the king onto the rook. `chess960Fen(n)` / `randomChess960Fen()` give start positions; X-FEN and Shredder-FEN castling are supported |
| `kingOfTheHill` | Also win by bringing your king to d4, e4, d5 or e5 |
| `threeCheck` | Also win by giving check three times (FEN counter `3+3`) |
| `antichess` | Captures are mandatory, the king is an ordinary piece; lose all your pieces (or get stalemated) to win |
| `horde` | White has 36 pawns and no king; black must capture them all |
| `racingKings` | No checks allowed; first king to reach the 8th rank wins (black may still draw) |

Pass the same `variant` to `<Chessboard>` so it shows the right legal moves. The engine is exported too:

```ts
import { Position, makeSan, parseSan, VARIANTS } from "react-chessboard-kit";

const pos = Position.fromFen(VARIANTS.horde.startFen, "horde");
const move = parseSan(pos, "e4")!;
const next = pos.play(move);
next.outcome(); // null | { winner: "w" | "b" | null, reason: "checkmate" | "hordeDestroyed" | ... }
```

## Voice control

`<AnalysisBoard voice />` adds a microphone button. Moves and commands are understood in **Spanish and English**:

- Moves: “caballo efe tres”, “e cuatro”, “alfil toma c seis”, “enroque corto”, “e ocho corona dama”, “knight f3”, “castle kingside”, NATO letters (“echo four”).
- Commands: atrás / back, siguiente / next, inicio / start, final / end, girar / flip, posición / position (reads the whole board aloud), “¿qué hay en e4?” / “what's on e4”, movimientos posibles / legal moves, repite / repeat, ayuda / help, deja de escuchar / stop listening.
- While voice is on, every move you land on is read aloud.

**Privacy:** by default (`requireLocal: true`) listening only starts when the browser confirms on-device speech recognition for the language (the Web Speech API `processLocally` / on-device models available in recent Chromium-based browsers). Otherwise nothing is recorded and an explanation is shown. Spoken feedback only uses voices installed on the device (`localService`). Pass `voice={{ requireLocal: false }}` to allow the browser's cloud recognition.

Use it with your own board through the hook:

```tsx
const voice = useVoiceControl({
  fen,
  variant,
  locale: "es",
  onCommand: (cmd) => {
    if (cmd.type === "move") playMove(cmd.move);
    if (cmd.type === "previous") goBack();
  },
});
// voice.start(), voice.stop(), voice.listening, voice.localRecognition, voice.installLocalModel(), voice.speak(text)
```

`parseVoiceCommand(text, fen, variant)`, `describeMove(san, locale)` and `describePosition(fen, variant, locale)` are exported for custom flows.

## Accessibility

- The board is an ARIA grid. Tab into it, move with the arrow keys, press Enter or Space to pick up a piece and again to drop it on a highlighted square; Escape cancels.
- Each square has a label such as “e4, white knight, legal move”; selections, moves, checks and results are announced through a live region (`locale="en" | "es"`).
- The promotion picker is a dialog with buttons. Animations are disabled when the user prefers reduced motion.

## `<Chessboard>` props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `position` | `string` | start position | FEN to display (`boardPosition` still works as an alias) |
| `variant` | `VariantName` | `"standard"` | Rules for legal moves |
| `onMove` | `(move: BoardMove) => void` | | `{ from, to, promotion, san, uci, fen, piece, captured, color }` |
| `orientation` | `"white" \| "black"` | `"white"` | Side at the bottom |
| `theme` | `ChessboardTheme` | `"default"` | `default`, `coral`, `dusk`, `marine`, `wheat`, `emerald`, `sandcastle` |
| `showNotation` | `boolean` | `true` | Show coordinates |
| `highlightMoves` | `boolean` | `true` | Show legal destinations of the selected piece |
| `allowMoves` | `boolean` | `true` | Allow interaction |
| `playerColor` | `"white" \| "black"` | | Only this color can move |
| `lastMove` | `[string, string] \| null` | | Highlight two squares |
| `shapes` / `onShapesChange` | `Shape[]` | | Controlled arrows and circles (`{ from, to?, color? }`) |
| `drawable` | `boolean` | `true` | Right-click drawing |
| `squareStyles` | `Record<string, CSSProperties>` | | Inline styles per square |
| `renderPiece` | `(info) => ReactNode` | | Custom pieces (`info.piece`, `color`, `role`, `square`) |
| `animationDuration` | `number` | `200` | Milliseconds, `0` disables |
| `locale` | `"en" \| "es"` | `"en"` | Language of labels and announcements |
| `boardWidth` | `number \| string` | `100%` | Board width (always square) |
| `className`, `style`, `aria-label` | | | Passed to the board |

Theme colors are CSS variables (`--rck-light`, `--rck-dark`, `--rck-selected`, `--rck-last-move`, `--rck-check`, ...), so you can define your own theme. All classes are prefixed with `rck-`.

## Migrating from v1

- Add `import "react-chessboard-kit/style.css"` (the CSS is no longer injected by JavaScript).
- `boardPosition` still works; `position` is the new name. `onMove` now also returns `san`, `uci` and `fen`, so `chess.js` is optional.
- The board is responsive: wrap it in a container with the width you want, or use `boardWidth`.
- Class names changed to the `rck-` prefix; the old global ids (`#e4`, `#promotion`) are gone.

## Credits and license

Code: MIT © Erick Antillon. Default piece images are derived from Colin M.L. Burnett's chess pieces (Wikimedia Commons) by Uray M. János and licensed CC BY-SA; the attribution is kept inside each SVG. Use `renderPiece` to ship your own set.
