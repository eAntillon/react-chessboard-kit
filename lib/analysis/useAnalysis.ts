import { useCallback, useMemo, useState } from "react";
import { Position, parseSquare } from "../chess/position";
import type { Move, Outcome, Role, VariantName } from "../chess/types";
import type { Shape } from "../types";
import { GameTree, type TreeNode } from "./tree";

export interface UseAnalysisOptions {
  /** Starting FEN (defaults to the variant's start position). Ignored when `pgn` is given. */
  fen?: string;
  variant?: VariantName;
  /** Load a game (with variations) instead of a FEN. Throws `PgnError` if invalid. */
  pgn?: string;
}

/** Anything the board or a user can produce as a move. */
export type MoveInput = Move | string | { from: string; to: string; promotion?: Role; uci?: string };

export interface Analysis {
  tree: GameTree;
  variant: VariantName;
  current: TreeNode;
  /** Nodes from the root to the current node. */
  path: TreeNode[];
  fen: string;
  position: Position;
  lastMove: [string, string] | null;
  outcome: Outcome | null;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Increments on every change (useful as an effect dependency). */
  version: number;
  /** Play a move from the current node. Returns the new node, or `undefined` if illegal. */
  play: (move: MoveInput) => TreeNode | undefined;
  goTo: (id: string) => void;
  back: () => void;
  forward: () => void;
  first: () => void;
  last: () => void;
  deleteNode: (id?: string) => void;
  promote: (id?: string) => void;
  makeMainline: (id?: string) => void;
  setShapes: (shapes: Shape[], id?: string) => void;
  setComment: (comment: string, id?: string) => void;
  setNags: (nags: number[], id?: string) => void;
  loadPgn: (pgn: string) => void;
  loadFen: (fen: string, variant?: VariantName) => void;
  reset: (variant?: VariantName) => void;
  toPgn: () => string;
}

function createTree({ fen, variant, pgn }: UseAnalysisOptions): GameTree {
  if (pgn) return GameTree.fromPgn(pgn);
  return new GameTree(fen, variant ?? "standard");
}

/** State for an analysis board: a move tree with variations, navigation and PGN import/export. */
export function useAnalysis(options: UseAnalysisOptions = {}): Analysis {
  const [tree, setTree] = useState(() => createTree(options));
  const [currentId, setCurrentId] = useState("root");
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const current = tree.get(currentId) ?? tree.root;
  // `version` invalidates memoized views of the (mutable) tree.
  const path = useMemo(() => tree.path(current.id), [tree, current, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const position = useMemo(() => Position.fromFen(current.fen, tree.variant), [current.fen, tree.variant]);
  const outcome = useMemo(() => position.outcome(), [position]);

  const toMove = (pos: Position, input: MoveInput): Move | string | undefined => {
    if (typeof input === "string") return input;
    if (typeof input.from === "number") return input as Move;
    // A BoardMove carries an unambiguous UCI (matters for Chess960 castling).
    if ("uci" in input && typeof input.uci === "string") return input.uci;
    const from = parseSquare(input.from as string);
    const to = parseSquare(input.to as string);
    if (from === undefined || to === undefined) return undefined;
    return pos.findMove(from, to, input.promotion);
  };

  const play = (input: MoveInput) => {
    const move = toMove(position, input);
    if (!move) return undefined;
    const node = tree.addMove(current.id, move);
    if (node) {
      setCurrentId(node.id);
      bump();
    }
    return node;
  };

  const goTo = (id: string) => {
    if (tree.get(id)) setCurrentId(id);
  };
  const back = () => {
    const parent = tree.parentOf(current.id);
    if (parent) setCurrentId(parent.id);
  };
  const forward = () => {
    const next = current.children[0];
    if (next) setCurrentId(next.id);
  };
  const first = () => setCurrentId(tree.root.id);
  const last = () => {
    const line = tree.mainline(current);
    setCurrentId(line[line.length - 1].id);
  };

  const deleteNode = (id = current.id) => {
    if (id === tree.root.id) return;
    const onPath = tree.path(current.id).some((n) => n.id === id);
    const parent = tree.delete(id);
    if (parent && onPath) setCurrentId(parent.id);
    bump();
  };
  const promote = (id = current.id) => {
    tree.promote(id);
    bump();
  };
  const makeMainline = (id = current.id) => {
    tree.makeMainline(id);
    bump();
  };
  const setShapes = (shapes: Shape[], id = current.id) => {
    tree.setShapes(id, shapes);
    bump();
  };
  const setComment = (comment: string, id = current.id) => {
    tree.setComment(id, comment);
    bump();
  };
  const setNags = (nags: number[], id = current.id) => {
    tree.setNags(id, nags);
    bump();
  };

  const replaceTree = (next: GameTree) => {
    setTree(next);
    setCurrentId(next.root.id);
    bump();
  };
  const loadPgn = (pgn: string) => replaceTree(GameTree.fromPgn(pgn));
  const loadFen = (fen: string, variant: VariantName = tree.variant) => replaceTree(new GameTree(fen, variant));
  const reset = (variant: VariantName = tree.variant) => replaceTree(new GameTree(undefined, variant));

  const move = current.move;
  return {
    tree,
    variant: tree.variant,
    current,
    path,
    fen: current.fen,
    position,
    lastMove: move ? [move.from, move.to] : null,
    outcome,
    canGoBack: current !== tree.root,
    canGoForward: current.children.length > 0,
    version,
    play,
    goTo,
    back,
    forward,
    first,
    last,
    deleteNode,
    promote,
    makeMainline,
    setShapes,
    setComment,
    setNags,
    loadPgn,
    loadFen,
    reset,
    toPgn: () => tree.toPgn(),
  };
}
