import { Position, squareName } from "../chess/position";
import { makeSan, makeUci, parseSan } from "../chess/san";
import type { Move, Role, VariantName } from "../chess/types";
import { VARIANTS, variantFromPgnTag } from "../chess/variants";
import type { Shape, ShapeColor } from "../types";

export interface MoveInfo {
  san: string;
  uci: string;
  from: string;
  /** For castling: the king's destination square (g1, c1, ...). */
  to: string;
  promotion?: Role;
}

export interface TreeNode {
  id: string;
  /** Half-moves since the (variant's) initial position; white moves land on odd plies. */
  ply: number;
  fen: string;
  /** Absent on the root. */
  move?: MoveInfo;
  comment?: string;
  /** Numeric Annotation Glyphs ($1 = !, $2 = ?, ...). */
  nags?: number[];
  shapes?: Shape[];
  /** `children[0]` is the main continuation, the rest are variations. */
  children: TreeNode[];
}

export class PgnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PgnError";
  }
}

let treeCounter = 0;

/** Mutable move tree with variations, comments, NAGs and drawn shapes (lichess-compatible PGN). */
export class GameTree {
  readonly root: TreeNode;
  readonly variant: VariantName;
  headers: Record<string, string>;
  private nodes = new Map<string, TreeNode>();
  private parents = new Map<string, TreeNode>();
  private prefix = `n${++treeCounter}-`;
  private counter = 0;

  constructor(fen?: string, variant: VariantName = "standard", headers: Record<string, string> = {}) {
    const pos = Position.fromFen(fen ?? VARIANTS[variant].startFen, variant);
    this.variant = variant;
    this.headers = { ...headers };
    this.root = {
      id: "root",
      ply: (pos.fullmoves - 1) * 2 + (pos.turn === "b" ? 1 : 0),
      fen: pos.toFen(),
      children: [],
    };
    this.nodes.set(this.root.id, this.root);
  }

  get(id: string): TreeNode | undefined {
    return this.nodes.get(id);
  }

  parentOf(id: string): TreeNode | undefined {
    return this.parents.get(id);
  }

  /** Nodes from the root to `id` (inclusive). */
  path(id: string): TreeNode[] {
    const out: TreeNode[] = [];
    let node = this.nodes.get(id);
    while (node) {
      out.unshift(node);
      node = this.parents.get(node.id);
    }
    return out;
  }

  /** Main continuation starting at `from` (inclusive). */
  mainline(from: TreeNode = this.root): TreeNode[] {
    const out = [from];
    let node = from;
    while (node.children[0]) {
      node = node.children[0];
      out.push(node);
    }
    return out;
  }

  /** Is `id` on the main line? */
  isMainline(id: string): boolean {
    return this.path(id).every((node, i, arr) => i === 0 || arr[i - 1].children[0] === node);
  }

  position(id: string): Position {
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Unknown node ${id}`);
    return Position.fromFen(node.fen, this.variant);
  }

  /**
   * Play a move after node `parentId`. Accepts a `Move`, SAN or UCI.
   * Returns the existing child if that move was already in the tree.
   */
  addMove(parentId: string, input: Move | string): TreeNode | undefined {
    const parent = this.nodes.get(parentId);
    if (!parent) return undefined;
    const pos = Position.fromFen(parent.fen, this.variant);
    const move = typeof input === "string" ? parseSan(pos, input) : pos.findMove(input.from, input.to, input.promotion);
    if (!move) return undefined;
    const uci = makeUci(pos, move);
    const existing = parent.children.find((c) => c.move?.uci === uci);
    if (existing) return existing;
    const after = pos.play(move);
    const to = pos.isCastling(move) ? pos.castlingTarget(move).king : move.to;
    const node: TreeNode = {
      id: this.prefix + ++this.counter,
      ply: parent.ply + 1,
      fen: after.toFen(),
      move: {
        san: makeSan(pos, move),
        uci,
        from: squareName(move.from),
        to: squareName(to),
        ...(move.promotion ? { promotion: move.promotion } : {}),
      },
      children: [],
    };
    parent.children.push(node);
    this.nodes.set(node.id, node);
    this.parents.set(node.id, parent);
    return node;
  }

  /** Remove a node and everything after it. Returns the parent. */
  delete(id: string): TreeNode | undefined {
    const parent = this.parents.get(id);
    const node = this.nodes.get(id);
    if (!parent || !node) return undefined;
    parent.children = parent.children.filter((c) => c !== node);
    const stack = [node];
    while (stack.length) {
      const n = stack.pop()!;
      this.nodes.delete(n.id);
      this.parents.delete(n.id);
      stack.push(...n.children);
    }
    return parent;
  }

  /** Move the variation containing `id` one level up (towards the main line). */
  promote(id: string): void {
    const path = this.path(id);
    for (let i = path.length - 1; i > 0; i--) {
      const parent = path[i - 1];
      const index = parent.children.indexOf(path[i]);
      if (index > 0) {
        parent.children.splice(index, 1);
        parent.children.unshift(path[i]);
        return;
      }
    }
  }

  /** Make the line through `id` the main line. */
  makeMainline(id: string): void {
    const path = this.path(id);
    for (let i = 1; i < path.length; i++) {
      const parent = path[i - 1];
      const index = parent.children.indexOf(path[i]);
      if (index > 0) {
        parent.children.splice(index, 1);
        parent.children.unshift(path[i]);
      }
    }
  }

  setComment(id: string, comment: string): void {
    const node = this.nodes.get(id);
    if (node) node.comment = comment.trim() || undefined;
  }

  setShapes(id: string, shapes: Shape[]): void {
    const node = this.nodes.get(id);
    if (node) node.shapes = shapes.length ? shapes : undefined;
  }

  setNags(id: string, nags: number[]): void {
    const node = this.nodes.get(id);
    if (node) node.nags = nags.length ? nags : undefined;
  }

  toPgn(): string {
    const headers: Record<string, string> = { ...this.headers };
    if (this.variant !== "standard") headers.Variant = VARIANTS[this.variant].title;
    const startFen = VARIANTS[this.variant].startFen;
    if (this.variant === "chess960" || this.root.fen !== Position.fromFen(startFen, this.variant).toFen()) {
      headers.FEN = this.root.fen;
      headers.SetUp = "1";
    }
    headers.Result ??= "*";
    const lines = Object.entries(headers).map(([k, v]) => `[${k} "${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`);

    const tokens: string[] = [];
    const rootComment = commentText(this.root);
    if (rootComment) tokens.push(`{ ${rootComment} }`);
    writeLine(this.root, tokens, true);
    tokens.push(headers.Result);
    return `${lines.join("\n")}${lines.length ? "\n\n" : ""}${wrap(tokens)}\n`;
  }

  /** Parse the first game of a PGN, including variations, comments, NAGs and `[%cal]`/`[%csl]` shapes. */
  static fromPgn(pgn: string): GameTree {
    const headers: Record<string, string> = {};
    let text = pgn.charCodeAt(0) === 0xfeff ? pgn.slice(1) : pgn; // strip a byte-order mark
    const headerRe = /^\s*\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]/;
    let m: RegExpMatchArray | null;
    while ((m = text.match(headerRe))) {
      headers[m[1]] = m[2].replace(/\\(.)/g, "$1");
      text = text.slice(m[0].length);
    }
    const variant = variantFromPgnTag(headers.Variant);
    const tree = new GameTree(headers.FEN, variant, headers);
    delete tree.headers.FEN;
    delete tree.headers.SetUp;
    delete tree.headers.Variant;

    let current: TreeNode = tree.root;
    let last: TreeNode | null = null;
    let pendingComment: string[] = [];
    const stack: Array<{ current: TreeNode; last: TreeNode | null }> = [];

    for (const token of tokenize(text)) {
      if (token.type === "move") {
        const node = tree.addMove(current.id, token.value);
        if (!node) {
          throw new PgnError(`Illegal or ambiguous move "${token.value}" after ${current.move?.san ?? "the start"}`);
        }
        if (token.nags.length) node.nags = [...(node.nags ?? []), ...token.nags];
        if (pendingComment.length) {
          applyComment(node, pendingComment.join(" "));
          pendingComment = [];
        }
        current = node;
        last = node;
      } else if (token.type === "nag") {
        if (last) last.nags = [...(last.nags ?? []), token.value];
      } else if (token.type === "comment") {
        if (last) applyComment(last, token.value);
        else if (current === tree.root && stack.length === 0) applyComment(tree.root, token.value);
        else pendingComment.push(token.value);
      } else if (token.type === "open") {
        stack.push({ current, last });
        const anchor = last ?? current;
        current = tree.parentOf(anchor.id) ?? tree.root;
        last = null;
      } else if (token.type === "close") {
        const frame = stack.pop();
        if (frame) ({ current, last } = frame);
        pendingComment = [];
      } else if (token.type === "result") {
        tree.headers.Result ??= token.value;
        break;
      }
    }
    return tree;
  }
}

/* ----------------------------- PGN helpers ----------------------------- */

const COLOR_LETTER: Record<ShapeColor, string> = { green: "G", red: "R", blue: "B", yellow: "Y" };
const LETTER_COLOR: Record<string, ShapeColor> = { G: "green", R: "red", B: "blue", Y: "yellow" };

function commentText(node: TreeNode): string {
  const parts: string[] = [];
  if (node.comment) parts.push(node.comment.replace(/[{}]/g, ""));
  const circles = node.shapes?.filter((s) => !s.to || s.to === s.from) ?? [];
  const arrows = node.shapes?.filter((s) => s.to && s.to !== s.from) ?? [];
  if (circles.length) parts.push(`[%csl ${circles.map((s) => COLOR_LETTER[s.color ?? "green"] + s.from).join(",")}]`);
  if (arrows.length) {
    parts.push(`[%cal ${arrows.map((s) => COLOR_LETTER[s.color ?? "green"] + s.from + s.to).join(",")}]`);
  }
  return parts.join(" ");
}

function applyComment(node: TreeNode, raw: string) {
  const shapes: Shape[] = [];
  const text = raw
    .replace(/\[%(csl|cal)\s+([^\]]*)\]/g, (_, kind: string, list: string) => {
      for (const item of list.split(",").map((s) => s.trim())) {
        const mm = item.match(/^([GRBY])([a-h][1-8])([a-h][1-8])?$/);
        if (!mm) continue;
        const color = LETTER_COLOR[mm[1]];
        if (kind === "cal" && mm[3]) shapes.push({ from: mm[2], to: mm[3], color });
        else if (kind === "csl") shapes.push({ from: mm[2], color });
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
  if (text) node.comment = node.comment ? `${node.comment} ${text}` : text;
  if (shapes.length) node.shapes = [...(node.shapes ?? []), ...shapes];
}

function writeNode(node: TreeNode, tokens: string[], forceNumber: boolean) {
  const white = node.ply % 2 === 1;
  const number = Math.ceil(node.ply / 2);
  if (white) tokens.push(`${number}.`);
  else if (forceNumber) tokens.push(`${number}...`);
  tokens.push(node.move!.san);
  for (const nag of node.nags ?? []) tokens.push(`$${nag}`);
  const comment = commentText(node);
  if (comment) tokens.push(`{ ${comment} }`);
}

function writeLine(from: TreeNode, tokens: string[], forceNumber: boolean) {
  let node = from;
  let force = forceNumber;
  while (node.children.length) {
    const [main, ...variations] = node.children;
    writeNode(main, tokens, force);
    force = !!commentText(main);
    for (const variation of variations) {
      tokens.push("(");
      writeNode(variation, tokens, true);
      writeLine(variation, tokens, !!commentText(variation));
      tokens.push(")");
      force = true;
    }
    node = main;
  }
}

function wrap(tokens: string[], width = 80): string {
  const lines: string[] = [];
  let line = "";
  for (const raw of tokens) {
    const glue = line === "" || line.endsWith("(") || raw === ")" ? "" : " ";
    if (line && (line + glue + raw).length > width) {
      lines.push(line);
      line = raw;
    } else {
      line += glue + raw;
    }
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

type Token =
  | { type: "move"; value: string; nags: number[] }
  | { type: "nag"; value: number }
  | { type: "comment"; value: string }
  | { type: "open" }
  | { type: "close" }
  | { type: "result"; value: string };

const SUFFIX_NAGS: Record<string, number> = { "!": 1, "?": 2, "!!": 3, "??": 4, "!?": 5, "?!": 6 };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === "{") {
      const end = text.indexOf("}", i + 1);
      const stop = end === -1 ? text.length : end;
      tokens.push({ type: "comment", value: text.slice(i + 1, stop).trim() });
      i = stop + 1;
    } else if (ch === ";") {
      const end = text.indexOf("\n", i);
      const stop = end === -1 ? text.length : end;
      tokens.push({ type: "comment", value: text.slice(i + 1, stop).trim() });
      i = stop;
    } else if (ch === "%" && (i === 0 || text[i - 1] === "\n")) {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end;
    } else if (ch === "(") {
      tokens.push({ type: "open" });
      i++;
    } else if (ch === ")") {
      tokens.push({ type: "close" });
      i++;
    } else {
      let j = i;
      while (j < text.length && !/[\s(){};]/.test(text[j])) j++;
      let word = text.slice(i, j);
      i = j;
      if (/^\$\d+$/.test(word)) {
        tokens.push({ type: "nag", value: Number(word.slice(1)) });
        continue;
      }
      if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) {
        tokens.push({ type: "result", value: word });
        continue;
      }
      word = word.replace(/^\d+\.+/, "");
      if (!word || /^\.+$/.test(word) || /^\d+$/.test(word)) continue;
      const suffix = word.match(/(!!|\?\?|!\?|\?!|!|\?)$/);
      const nags: number[] = [];
      if (suffix) {
        nags.push(SUFFIX_NAGS[suffix[1]]);
        word = word.slice(0, -suffix[1].length);
      }
      if (word === "--" || word === "Z0") continue; // null moves are not supported
      tokens.push({ type: "move", value: word, nags });
    }
  }
  return tokens;
}
