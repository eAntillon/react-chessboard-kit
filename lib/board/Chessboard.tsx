import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Position, parsePlacement, parseSquare, roleOf, sideOf, squareName } from "../chess/position";
import { makeSan, makeUci } from "../chess/san";
import type { Move, Role, Side, VariantName } from "../chess/types";
import { STANDARD_FEN } from "../chess/variants";
import { STRINGS, describePiece, pieceName } from "../i18n";
import type { ChessboardTheme, Locale, Orientation, Shape, ShapeColor } from "../types";
import { describeMove } from "../voice/describe";
import { computeAnimations, displayToSquare, squareToDisplay } from "./geometry";
import { Shapes } from "./Shapes";

export interface BoardMove {
  from: string;
  /** Destination of the moved piece. For castling this is the king's square (g1, c1, ...). */
  to: string;
  promotion?: Role;
  san: string;
  /** UCI. Chess960 castling is written king → rook (`e1h1`), otherwise king → destination (`e1g1`). */
  uci: string;
  /** FEN after the move. */
  fen: string;
  /** Moved piece as a FEN letter (`N`, `p`, ...). */
  piece: string;
  /** Captured piece as a FEN letter, if any. */
  captured?: string;
  color: Orientation;
}

export interface PieceRenderInfo {
  /** FEN letter, e.g. `K` or `n`. */
  piece: string;
  color: Orientation;
  role: Role;
  square: string;
}

export interface ChessboardProps {
  /** Position as FEN. Defaults to the standard starting position. */
  position?: string;
  /** @deprecated v1 name of `position`. */
  boardPosition?: string;
  /** Rule set used to compute legal moves. Default `"standard"`. */
  variant?: VariantName;
  orientation?: Orientation;
  theme?: ChessboardTheme;
  /** Show file/rank coordinates. Default `true`. */
  showNotation?: boolean;
  /** Mark legal destinations with a dot for a move or a frame for a capture. Default `true`. */
  highlightMoves?: boolean;
  /** Allow the user to move pieces. Default `true`. */
  allowMoves?: boolean;
  /** Only let this color move (e.g. when playing against an engine). */
  playerColor?: Orientation;
  /** Called with a legal move. The board is controlled: update `position` to apply it. */
  onMove?: (move: BoardMove) => void;
  /** Squares to highlight as the last move, e.g. `["e2", "e4"]`. */
  lastMove?: readonly [string, string] | null;
  /** Controlled arrows/circles. Right-click (or right-drag) draws; Shift = red, Alt = blue, Shift+Alt = yellow. */
  shapes?: Shape[];
  onShapesChange?: (shapes: Shape[]) => void;
  /** Allow drawing shapes with the right mouse button. Default `true`. */
  drawable?: boolean;
  /** Extra inline styles per square, e.g. `{ e4: { background: "gold" } }`. */
  squareStyles?: Partial<Record<string, CSSProperties>>;
  /** Render custom pieces (SVG, images, ...). Fills the square. */
  renderPiece?: (info: PieceRenderInfo) => ReactNode;
  /** Move animation in ms (0 disables). Always disabled when the user prefers reduced motion. Default 200. */
  animationDuration?: number;
  /** Language for screen reader labels and announcements. Default `"en"`. */
  locale?: Locale;
  /** CSS width. By default the board fills its container (it is always square). */
  boardWidth?: number | string;
  className?: string;
  style?: CSSProperties;
  "aria-label"?: string;
}

interface PromotionRequest {
  from: number;
  to: number;
  roles: Role[];
  animate: boolean;
}

const pieceKey = (p: string) => (sideOf(p) === "w" ? "w" : "b") + p.toUpperCase();

function shapeColor(e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): ShapeColor {
  const red = e.shiftKey || e.ctrlKey;
  const blue = e.altKey || e.metaKey;
  if (red && blue) return "yellow";
  if (red) return "red";
  if (blue) return "blue";
  return "green";
}

function placeGhost(board: HTMLElement | null, ghost: HTMLElement | null, x: number, y: number) {
  const rect = board?.getBoundingClientRect();
  if (!rect || !ghost) return;
  const size = rect.width / 8;
  ghost.style.transform = `translate(${x - rect.left - size / 2}px, ${y - rect.top - size / 2}px)`;
}

// useLayoutEffect warns during server rendering in React 18; effects never run there anyway.
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function Chessboard({
  position,
  boardPosition,
  variant = "standard",
  orientation = "white",
  theme = "default",
  showNotation = true,
  highlightMoves = true,
  allowMoves = true,
  playerColor,
  onMove,
  lastMove,
  shapes: controlledShapes,
  onShapesChange,
  drawable = true,
  squareStyles,
  renderPiece,
  animationDuration = 200,
  locale = "en",
  boardWidth,
  className,
  style,
  "aria-label": ariaLabel,
}: ChessboardProps) {
  const fen = position ?? boardPosition ?? STANDARD_FEN;
  const strings = STRINGS[locale];
  const instructionsId = useId();

  // A FEN that is invalid for the variant is still drawn, just without legal moves.
  const { pos, board } = useMemo(() => {
    try {
      const p = Position.fromFen(fen, variant);
      return { pos: p as Position | null, board: p.board };
    } catch {
      try {
        return { pos: null, board: parsePlacement(fen.trim().split(/\s+/)[0]) as ReadonlyArray<string | null> };
      } catch {
        return { pos: null, board: new Array<string | null>(64).fill(null) as ReadonlyArray<string | null> };
      }
    }
  }, [fen, variant]);

  const [selected, setSelected] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<PromotionRequest | null>(null);
  const [focused, setFocused] = useState<number>(() => displayToSquare(0, 7, orientation));
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drawPreview, setDrawPreview] = useState<Shape | null>(null);
  const [internalShapes, setInternalShapes] = useState<Shape[]>([]);
  const [announcement, setAnnouncement] = useState("");

  // Reset transient state when the position changes (React's "adjust state during render" pattern).
  const [prevFen, setPrevFen] = useState(fen);
  if (prevFen !== fen) {
    setPrevFen(fen);
    setSelected(null);
    setPromotion(null);
  }

  const shapes = controlledShapes ?? internalShapes;
  const setShapes = (next: Shape[]) => {
    if (controlledShapes === undefined) setInternalShapes(next);
    onShapesChange?.(next);
  };

  const canMove = (side: Side) =>
    allowMoves && !!pos && pos.turn === side && (!playerColor || (playerColor === "white") === (side === "w"));
  const isSelectable = (sq: number) => {
    const p = board[sq];
    return !!p && !!pos && sideOf(p) === pos.turn && canMove(pos.turn);
  };

  const { destinations, captures } = useMemo(() => {
    if (selected === null || !pos || !isSelectableStatic(pos, board, selected)) {
      return { destinations: [], captures: new Set<number>() };
    }
    const captures = new Set(
      pos.legalMovesFrom(selected).filter((move) => pos.isCapture(move)).map((move) => move.to),
    );
    return { destinations: pos.destinations(selected), captures };
  }, [pos, board, selected]);
  const checkSquare = pos?.isCheck() ? pos.kingSquare() : undefined;
  const lastMoveSquares = new Set((lastMove ?? []).map((s) => parseSquare(s)).filter((s) => s !== undefined));

  const announce = (text: string) =>
    setAnnouncement((prev) => (prev === text ? text + String.fromCharCode(160) : text));

  /* ------------------------------ moves ------------------------------ */

  const boardRef = useRef<HTMLDivElement>(null);
  const cellRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pieceRefs = useRef<Array<HTMLDivElement | null>>([]);
  const ghostRef = useRef<HTMLDivElement>(null);
  const skipAnimation = useRef<number | null>(null);
  const prevBoard = useRef<ReadonlyArray<string | null> | null>(null);
  const focusRequested = useRef(false);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<{
    from: number;
    startX: number;
    startY: number;
    pointerId: number;
    active: boolean;
    wasSelected: boolean;
  } | null>(null);
  const drawing = useRef<{ from: number; color: ShapeColor; pointerId: number } | null>(null);

  const commit = (move: Move, animate: boolean) => {
    if (!pos) return;
    const castle = pos.isCastling(move);
    const to = castle ? pos.castlingTarget(move).king : move.to;
    const san = makeSan(pos, move);
    const after = pos.play(move);
    const piece = board[move.from]!;
    let captured: string | undefined;
    if (pos.isCapture(move)) {
      captured = board[move.to] ?? (pos.turn === "w" ? "p" : "P");
    }
    if (!animate) skipAnimation.current = to;
    setSelected(null);
    setPromotion(null);
    announce(describeMove(san, locale));
    onMove?.({
      from: squareName(move.from),
      to: squareName(to),
      ...(move.promotion ? { promotion: move.promotion } : {}),
      san,
      uci: makeUci(pos, move),
      fen: after.toFen(),
      piece,
      ...(captured ? { captured } : {}),
      color: pos.turn === "w" ? "white" : "black",
    });
  };

  /** Try to move from → to. Returns true if a move (or a promotion choice) happened. */
  const attemptMove = (from: number, to: number, animate: boolean): boolean => {
    if (!pos || !isSelectable(from)) return false;
    const promotions = pos
      .legalMovesFrom(from)
      .filter((m) => m.to === to && m.promotion)
      .map((m) => m.promotion!);
    if (promotions.length) {
      setPromotion({ from, to, roles: promotions, animate });
      return true;
    }
    const move = pos.findMove(from, to);
    if (!move) return false;
    commit(move, animate);
    return true;
  };

  const choosePromotion = (role: Role) => {
    if (!pos || !promotion) return;
    const move = pos.findMove(promotion.from, promotion.to, role);
    if (move) commit(move, promotion.animate);
  };

  const select = (sq: number) => {
    setSelected(sq);
    const p = board[sq];
    if (p && pos) {
      announce(
        strings.selectedAnnouncement(describePiece(sideOf(p), roleOf(p), locale), squareName(sq), pos.destinations(sq).length),
      );
    }
  };

  /** Click / Enter / Space on a square. */
  const activate = (sq: number, animate: boolean) => {
    if (selected !== null && selected !== sq && destinations.includes(sq)) {
      attemptMove(selected, sq, animate);
    } else if (selected === sq) {
      setSelected(null);
      announce(strings.deselected);
    } else if (isSelectable(sq)) {
      select(sq);
    } else if (selected !== null) {
      setSelected(null);
      announce(strings.illegal);
    }
  };

  /* ---------------------------- animations --------------------------- */

  useIsomorphicLayoutEffect(() => {
    const prev = prevBoard.current;
    prevBoard.current = board;
    const skip = skipAnimation.current;
    skipAnimation.current = null;
    if (!prev || prev === board || animationDuration <= 0 || prefersReducedMotion()) return;
    for (const { from, to } of computeAnimations(prev, board)) {
      if (to === skip) continue;
      const el = pieceRefs.current[to];
      if (!el || typeof el.animate !== "function") continue;
      const [fc, fr] = squareToDisplay(from, orientation);
      const [tc, tr] = squareToDisplay(to, orientation);
      el.animate(
        [
          { transform: `translate(${(fc - tc) * 100}%, ${(fr - tr) * 100}%)`, zIndex: 5 },
          { transform: "translate(0, 0)", zIndex: 5 },
        ],
        { duration: animationDuration, easing: "ease-out" },
      );
    }
    // Orientation is read for geometry only; flipping the board must not trigger animations.
  }, [board, animationDuration]);

  useEffect(() => {
    if (focusRequested.current) {
      focusRequested.current = false;
      cellRefs.current[focused]?.focus({ preventScroll: false });
    }
  }, [focused]);

  // Place the drag ghost under the pointer as soon as it mounts (no flash at the corner).
  useIsomorphicLayoutEffect(() => {
    if (dragFrom !== null && lastPointer.current) {
      placeGhost(boardRef.current, ghostRef.current, lastPointer.current.x, lastPointer.current.y);
    }
  }, [dragFrom]);

  /* ------------------------------ pointer ---------------------------- */

  const squareFromPoint = (x: number, y: number): number | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    const col = Math.floor(((x - rect.left) / rect.width) * 8);
    const row = Math.floor(((y - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return displayToSquare(col, row, orientation);
  };

  const squareFromEvent = (e: ReactPointerEvent): number | null => {
    const el = (e.target as Element | null)?.closest?.("[data-square]");
    if (el && boardRef.current?.contains(el)) return parseSquare(el.getAttribute("data-square") ?? "") ?? null;
    return squareFromPoint(e.clientX, e.clientY);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (promotion) return;
    if ((e.target as Element).closest?.(".rck-promotion, .rck-promotion-backdrop")) return;
    const sq = squareFromEvent(e);
    if (sq === null) return;

    if (e.button === 2) {
      if (!drawable) return;
      e.preventDefault();
      const color = shapeColor(e);
      drawing.current = { from: sq, color, pointerId: e.pointerId };
      setDrawPreview({ from: squareName(sq), color });
      boardRef.current?.setPointerCapture?.(e.pointerId);
      return;
    }
    if (e.button > 0) return;

    if (drawable && shapes.length) setShapes([]);
    setFocused(sq);

    if (selected !== null && selected !== sq && destinations.includes(sq)) {
      attemptMove(selected, sq, true);
      return;
    }
    if (isSelectable(sq)) {
      const wasSelected = selected === sq;
      if (!wasSelected) select(sq);
      drag.current = { from: sq, startX: e.clientX, startY: e.clientY, pointerId: e.pointerId, active: false, wasSelected };
      lastPointer.current = { x: e.clientX, y: e.clientY };
      boardRef.current?.setPointerCapture?.(e.pointerId);
    } else if (selected !== null) {
      setSelected(null);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const draw = drawing.current;
    if (draw && draw.pointerId === e.pointerId) {
      const over = squareFromPoint(e.clientX, e.clientY);
      const to = over === null || over === draw.from ? undefined : squareName(over);
      setDrawPreview((prev) =>
        prev && prev.to === to ? prev : { from: squareName(draw.from), ...(to ? { to } : {}), color: draw.color },
      );
      return;
    }
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    lastPointer.current = { x: e.clientX, y: e.clientY };
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
      d.active = true;
      setDragFrom(d.from);
    }
    placeGhost(boardRef.current, ghostRef.current, e.clientX, e.clientY);
    const over = squareFromPoint(e.clientX, e.clientY);
    setHover((prev) => (prev === over ? prev : over));
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const draw = drawing.current;
    if (draw && draw.pointerId === e.pointerId) {
      drawing.current = null;
      setDrawPreview(null);
      const over = cancelled ? null : squareFromPoint(e.clientX, e.clientY);
      if (over !== null) {
        const shape: Shape = { from: squareName(draw.from), ...(over !== draw.from ? { to: squareName(over) } : {}), color: draw.color };
        const same = (s: Shape) => s.from === shape.from && (s.to ?? s.from) === (shape.to ?? shape.from);
        const existing = shapes.find(same);
        if (!existing) setShapes([...shapes, shape]);
        else if ((existing.color ?? "green") === shape.color) setShapes(shapes.filter((s) => !same(s)));
        else setShapes(shapes.map((s) => (same(s) ? shape : s)));
      }
      return;
    }
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (d.active) {
      setDragFrom(null);
      setHover(null);
      const to = cancelled ? null : squareFromPoint(e.clientX, e.clientY);
      if (to !== null && to !== d.from && destinations.includes(to)) attemptMove(d.from, to, false);
    } else if (d.wasSelected && !cancelled) {
      setSelected(null);
      announce(strings.deselected);
    }
  };

  /* ------------------------------ keyboard --------------------------- */

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (promotion) return;
    let [col, row] = squareToDisplay(focused, orientation);
    switch (e.key) {
      case "ArrowUp": row = Math.max(0, row - 1); break;
      case "ArrowDown": row = Math.min(7, row + 1); break;
      case "ArrowLeft": col = Math.max(0, col - 1); break;
      case "ArrowRight": col = Math.min(7, col + 1); break;
      case "Home": col = 0; break;
      case "End": col = 7; break;
      case "Enter":
      case " ":
        e.preventDefault();
        activate(focused, true);
        return;
      case "Escape":
        if (selected !== null) {
          e.preventDefault();
          setSelected(null);
          announce(strings.deselected);
        }
        return;
      default:
        return;
    }
    e.preventDefault();
    focusRequested.current = true;
    setFocused(displayToSquare(col, row, orientation));
  };

  /* ------------------------------ render ----------------------------- */

  const allShapes = drawPreview ? [...shapes, drawPreview] : shapes;
  const renderPieceNode = (p: string, sq: number) => {
    const info: PieceRenderInfo = {
      piece: p,
      color: sideOf(p) === "w" ? "white" : "black",
      role: roleOf(p),
      square: squareName(sq),
    };
    return renderPiece ? renderPiece(info) : null;
  };

  const rows = [];
  for (let row = 0; row < 8; row++) {
    const cells = [];
    for (let col = 0; col < 8; col++) {
      const sq = displayToSquare(col, row, orientation);
      const name = squareName(sq);
      const p = board[sq];
      const light = ((sq & 7) + (sq >> 3)) % 2 === 1;
      const isDestination = destinations.includes(sq);
      const isTarget = highlightMoves && isDestination;
      const isCapture = captures.has(sq);
      const labelParts = [name, p ? describePiece(sideOf(p), roleOf(p), locale) : strings.empty];
      if (selected === sq) labelParts.push(strings.selected);
      if (isDestination) labelParts.push(isCapture ? strings.legalCapture : strings.legalTarget);
      if (checkSquare === sq) labelParts.push(strings.check);
      const classes = [
        "rck-square",
        light ? "rck-square--light" : "rck-square--dark",
        lastMoveSquares.has(sq) && "rck-square--last-move",
        selected === sq && "rck-square--selected",
        checkSquare === sq && "rck-square--check",
        isTarget && "rck-square--target",
        isTarget && isCapture && "rck-square--capture",
        dragFrom !== null && hover === sq && isDestination && "rck-square--hover",
        isSelectable(sq) && "rck-square--movable",
        variant === "kingOfTheHill" && (sq === 27 || sq === 28 || sq === 35 || sq === 36) && "rck-square--hill",
      ]
        .filter(Boolean)
        .join(" ");
      cells.push(
        <div
          key={sq}
          ref={(el) => {
            cellRefs.current[sq] = el;
          }}
          role="gridcell"
          className={classes}
          data-square={name}
          tabIndex={sq === focused ? 0 : -1}
          aria-label={labelParts.join(", ")}
          aria-selected={selected === sq}
          style={squareStyles?.[name]}
        >
          {showNotation && col === 0 && <span className="rck-coord rck-coord--rank" aria-hidden="true">{name[1]}</span>}
          {showNotation && row === 7 && <span className="rck-coord rck-coord--file" aria-hidden="true">{name[0]}</span>}
          {p && (
            <div
              ref={(el) => {
                pieceRefs.current[sq] = el;
              }}
              className={`rck-piece${renderPiece ? " rck-piece--custom" : ""}${dragFrom === sq ? " rck-piece--dragging" : ""}`}
              data-piece={pieceKey(p)}
              aria-hidden="true"
            >
              {renderPieceNode(p, sq)}
            </div>
          )}
        </div>,
      );
    }
    rows.push(
      <div key={row} role="row" className="rck-row">
        {cells}
      </div>,
    );
  }

  const promotionUi = (() => {
    if (!promotion || !pos) return null;
    const [col, row] = squareToDisplay(promotion.to, orientation);
    const fromTop = row === 0;
    const side = pos.turn;
    return (
      <>
        <div className="rck-promotion-backdrop" onClick={() => setPromotion(null)} aria-hidden="true" />
        <div
          className={`rck-promotion${fromTop ? "" : " rck-promotion--from-bottom"}`}
          style={{ left: `${col * 12.5}%`, ...(fromTop ? { top: 0 } : { bottom: 0 }) }}
          role="dialog"
          aria-label={strings.promoteTo}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setPromotion(null);
              cellRefs.current[focused]?.focus();
            }
          }}
        >
          {promotion.roles.map((role, i) => {
            const p = side === "w" ? role.toUpperCase() : role;
            return (
              <button
                key={role}
                type="button"
                className="rck-promotion-option"
                aria-label={`${strings.promoteTo} ${pieceName(role, locale)}`}
                autoFocus={i === 0}
                onClick={() => choosePromotion(role)}
              >
                <div className={`rck-piece${renderPiece ? " rck-piece--custom" : ""}`} data-piece={pieceKey(p)}>
                  {renderPieceNode(p, promotion.to)}
                </div>
              </button>
            );
          })}
        </div>
      </>
    );
  })();

  return (
    <div
      ref={boardRef}
      className={`rck-board rck-theme-${theme}${className ? ` ${className}` : ""}`}
      style={{ ...style, ...(boardWidth !== undefined ? { width: boardWidth } : {}) }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPointer(e, false)}
      onPointerCancel={(e) => endPointer(e, true)}
      onContextMenu={(e) => {
        if (drawable) e.preventDefault();
      }}
    >
      <div
        className="rck-grid"
        role="grid"
        aria-label={ariaLabel ?? strings.board}
        aria-describedby={instructionsId}
        onKeyDown={onKeyDown}
      >
        {rows}
      </div>
      <Shapes shapes={allShapes} orientation={orientation} />
      {dragFrom !== null && board[dragFrom] && (
        <div ref={ghostRef} className="rck-ghost" aria-hidden="true">
          <div className={`rck-piece${renderPiece ? " rck-piece--custom" : ""}`} data-piece={pieceKey(board[dragFrom]!)}>
            {renderPieceNode(board[dragFrom]!, dragFrom)}
          </div>
        </div>
      )}
      {promotionUi}
      <div className="rck-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      <p id={instructionsId} className="rck-sr-only">
        {strings.instructions}
      </p>
    </div>
  );
}

/** Pure version of `isSelectable` for memoization (ignores allowMoves/playerColor, which only gate interaction). */
function isSelectableStatic(pos: Position, board: ReadonlyArray<string | null>, sq: number): boolean {
  const p = board[sq];
  return !!p && sideOf(p) === pos.turn;
}
