import { type ReactNode, useEffect, useRef } from "react";
import { STRINGS } from "../i18n";
import type { Locale } from "../types";
import { describeMove } from "../voice/describe";
import type { GameTree, TreeNode } from "./tree";

const NAG_GLYPHS: Record<number, string> = {
  1: "!", 2: "?", 3: "!!", 4: "??", 5: "!?", 6: "?!", 10: "=", 13: "∞", 14: "⩲", 15: "⩱", 16: "±", 17: "∓", 18: "+−", 19: "−+",
};

export interface MoveListProps {
  tree: GameTree;
  currentId: string;
  onSelect: (id: string) => void;
  locale?: Locale;
  /** Pass `analysis.version` so the list re-renders when the (mutable) tree changes. */
  version?: number;
  className?: string;
}

/** Move list with nested variations, comments and NAGs. Each move is a button. */
export function MoveList({ tree, currentId, onSelect, locale = "en", className }: MoveListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const strings = STRINGS[locale];

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const active = container.querySelector<HTMLElement>('[aria-current="true"]');
    if (!active) {
      container.scrollTop = 0;
      return;
    }
    const headerHeight = container.firstElementChild?.getBoundingClientRect().height ?? 0;
    const top = active.offsetTop; // .rck-moves is position: relative
    if (top < container.scrollTop + headerHeight) container.scrollTop = top - headerHeight;
    else if (top + active.offsetHeight > container.scrollTop + container.clientHeight) {
      container.scrollTop = top + active.offsetHeight - container.clientHeight;
    }
  }, [currentId, tree]);

  const moveButton = (node: TreeNode, main = false) => {
    const white = node.ply % 2 === 1;
    const number = Math.ceil(node.ply / 2);
    const label = white ? `${number}.` : `${number}...`;
    const nags = (node.nags ?? []).map((n) => NAG_GLYPHS[n] ?? `$${n}`).join("");
    return (
      <button
        type="button"
        className={`rck-move${main ? " rck-mainline-move" : ""}`}
        aria-current={node.id === currentId ? "true" : undefined}
        aria-label={`${label} ${describeMove(node.move!.san, locale)}`}
        onClick={() => onSelect(node.id)}
        data-node-id={node.id}
      >
        {node.move!.san}
        {nags && <span className="rck-nag">{nags}</span>}
      </button>
    );
  };

  const renderVariation = (from: TreeNode): ReactNode => {
    const moves: ReactNode[] = [];
    let node = from;
    let showNumber = true;
    let alternatives: TreeNode[] = [];
    for (;;) {
      const white = node.ply % 2 === 1;
      moves.push(
        <span key={node.id}>
          {(white || showNumber) && (
            <span className="rck-move-number" aria-hidden="true">
              {Math.ceil(node.ply / 2)}{white ? "." : "..."}
            </span>
          )}
          {moveButton(node)}
          {node.comment && <span className="rck-comment">{node.comment}</span>}
        </span>,
        ...alternatives.map(renderVariation),
      );
      const [next, ...siblings] = node.children;
      if (!next) break;
      showNumber = !!node.comment || alternatives.length > 0;
      node = next;
      alternatives = siblings;
    }
    return <span className="rck-variation" key={from.id}>{moves}</span>;
  };

  const renderNotes = (move: TreeNode, alternatives: TreeNode[]) => {
    if (!move.comment && !alternatives.length) return null;
    return (
      <div className="rck-sheet-interrupt">
        {move.comment && (
          <span className="rck-comment">
            <strong>{move.move!.san}</strong> {move.comment}
          </span>
        )}
        {alternatives.map(renderVariation)}
      </div>
    );
  };

  const rows: ReactNode[] = [];
  let parent = tree.root;
  while (parent.children.length) {
    const [first, ...alternatives] = parent.children;
    const white = first.ply % 2 === 1 ? first : undefined;
    const black = white ? white.children[0] : first;
    rows.push(
      <div className="rck-sheet" key={first.id}>
        <span className="rck-sheet-index" aria-hidden="true">{Math.ceil(first.ply / 2)}</span>
        {white ? moveButton(white, true) : <span className="rck-sheet-empty" />}
        {black ? moveButton(black, true) : <span className="rck-sheet-empty" />}
        {renderNotes(first, alternatives)}
        {white && black && renderNotes(black, white.children.slice(1))}
      </div>,
    );
    parent = black ?? first;
  }

  return (
    <div ref={containerRef} className={`rck-moves${className ? ` ${className}` : ""}`} aria-label={strings.moves} role="group">
      <div className="rck-sheet rck-sheet-header">
        <span className="rck-sheet-index" aria-hidden="true">#</span>
        <span>{locale === "es" ? "Blancas" : "White"}</span>
        <span>{locale === "es" ? "Negras" : "Black"}</span>
      </div>
      {tree.root.comment && <div className="rck-sheet-interrupt"><span className="rck-comment">{tree.root.comment}</span></div>}
      {rows.length ? rows : <p className="rck-moves-empty">{strings.noMovesYet}</p>}
    </div>
  );
}
