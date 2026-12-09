import { FILES, Position, parseSquare, roleOf, squareFile, squareName, squareRank } from "./position";
import type { Move, Role } from "./types";

/** Standard Algebraic Notation for a legal move (with `+` / `#`). */
export function makeSan(pos: Position, move: Move): string {
  return makeSanWithoutSuffix(pos, move) + sanSuffix(pos, move);
}

function sanSuffix(pos: Position, move: Move): string {
  if (pos.variant === "antichess" || pos.variant === "racingKings") return "";
  const after = pos.play(move);
  if (!after.isCheck()) return "";
  return after.legalMoves().length === 0 && !after.variantOutcome() ? "#" : "+";
}

export function makeSanWithoutSuffix(pos: Position, move: Move): string {
  const piece = pos.pieceAt(move.from);
  if (!piece) return "--";
  if (pos.isCastling(move)) {
    return squareFile(move.to) > squareFile(move.from) ? "O-O" : "O-O-O";
  }
  const role = roleOf(piece);
  const capture = pos.isCapture(move);
  if (role === "p") {
    let san = capture ? `${FILES[squareFile(move.from)]}x${squareName(move.to)}` : squareName(move.to);
    if (move.promotion) san += `=${move.promotion.toUpperCase()}`;
    return san;
  }
  let san = role.toUpperCase();
  const others = pos
    .legalMoves()
    .filter((m) => m.to === move.to && m.from !== move.from && pos.pieceAt(m.from) === piece && !pos.isCastling(m));
  if (others.length) {
    const sameFile = others.some((m) => squareFile(m.from) === squareFile(move.from));
    const sameRank = others.some((m) => squareRank(m.from) === squareRank(move.from));
    if (!sameFile) san += FILES[squareFile(move.from)];
    else if (!sameRank) san += String(squareRank(move.from) + 1);
    else san += squareName(move.from);
  }
  if (capture) san += "x";
  return san + squareName(move.to);
}

const SAN_RE = /^([NBRQK])?([a-h])?([1-8])?[x:-]?([a-h][1-8])(?:=?([NBRQKnbrqk]))?$/;

/**
 * Parse SAN (lenient: accepts `0-0`, missing `=`, overspecified origins) or UCI.
 * Returns `undefined` if the move is illegal or ambiguous.
 */
export function parseSan(pos: Position, input: string): Move | undefined {
  const san = input.trim().replace(/[+#?!]+$/, "").replace(/0/g, "O");
  const legal = pos.legalMoves();

  if (san === "O-O" || san === "O-O-O") {
    const kingSide = san === "O-O";
    const matches = legal.filter(
      (m) => pos.isCastling(m) && squareFile(m.to) > squareFile(m.from) === kingSide,
    );
    return matches.length === 1 ? matches[0] : undefined;
  }

  const uci = san.match(/^([a-h][1-8])([a-h][1-8])([qrbnk])?$/);
  if (uci) {
    const from = parseSquare(uci[1])!;
    const to = parseSquare(uci[2])!;
    return pos.findMove(from, to, uci[3] as Role | undefined);
  }

  const m = san.match(SAN_RE);
  if (!m) return undefined;
  const role = (m[1]?.toLowerCase() ?? "p") as Role;
  const fromFile = m[2] ? m[2].charCodeAt(0) - 97 : undefined;
  const fromRank = m[3] ? Number(m[3]) - 1 : undefined;
  const to = parseSquare(m[4])!;
  const promotion = m[5]?.toLowerCase() as Role | undefined;
  const matches = legal.filter((mv) => {
    const piece = pos.pieceAt(mv.from);
    if (!piece || roleOf(piece) !== role || pos.isCastling(mv)) return false;
    if (mv.to !== to) return false;
    if (fromFile !== undefined && squareFile(mv.from) !== fromFile) return false;
    if (fromRank !== undefined && squareRank(mv.from) !== fromRank) return false;
    if ((mv.promotion ?? undefined) !== promotion) return false;
    return true;
  });
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * UCI notation. Chess960 castling is written king → rook, otherwise king → destination
 * (unless that destination is also a plain king move, which only happens in 960-style setups).
 */
export function makeUci(pos: Position, move: Move): string {
  let to = move.to;
  if (pos.isCastling(move) && pos.variant !== "chess960") {
    const king = pos.castlingTarget(move).king;
    const plainKingMove = pos.legalMoves().some((m) => m.from === move.from && m.to === king && !pos.isCastling(m));
    if (!plainKingMove) to = king;
  }
  return squareName(move.from) + squareName(to) + (move.promotion ?? "");
}
