import type { Move, Outcome, Role, Side, VariantName } from "./types";

export const FILES = "abcdefgh";

export const squareFile = (sq: number) => sq & 7;
export const squareRank = (sq: number) => sq >> 3;

export function squareName(sq: number): string {
  return FILES[sq & 7] + String((sq >> 3) + 1);
}

export function parseSquare(name: string): number | undefined {
  if (!/^[a-h][1-8]$/.test(name)) return undefined;
  return name.charCodeAt(0) - 97 + 8 * (name.charCodeAt(1) - 49);
}

export const sideOf = (piece: string): Side => (piece === piece.toUpperCase() ? "w" : "b");
export const roleOf = (piece: string): Role => piece.toLowerCase() as Role;
export const pieceCode = (side: Side, role: Role) => (side === "w" ? role.toUpperCase() : role);
export const opposite = (side: Side): Side => (side === "w" ? "b" : "w");

const KNIGHT: ReadonlyArray<[number, number]> = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING: ReadonlyArray<[number, number]> = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const ROOK_DIRS: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS: ReadonlyArray<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const CENTER = [27, 28, 35, 36]; // d4 e4 d5 e5

type Board = ReadonlyArray<string | null>;

/** Is `sq` attacked by any piece of side `by`? (Occupancy of `sq` itself is irrelevant.) */
export function isAttacked(board: Board, sq: number, by: Side): boolean {
  const f = sq & 7;
  const r = sq >> 3;
  const pawnRank = by === "w" ? r - 1 : r + 1;
  const pawn = by === "w" ? "P" : "p";
  if (pawnRank >= 0 && pawnRank <= 7) {
    if (f > 0 && board[pawnRank * 8 + f - 1] === pawn) return true;
    if (f < 7 && board[pawnRank * 8 + f + 1] === pawn) return true;
  }
  const knight = by === "w" ? "N" : "n";
  for (const [df, dr] of KNIGHT) {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && board[nr * 8 + nf] === knight) return true;
  }
  const king = by === "w" ? "K" : "k";
  for (const [df, dr] of KING) {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && board[nr * 8 + nf] === king) return true;
  }
  const queen = by === "w" ? "Q" : "q";
  const rook = by === "w" ? "R" : "r";
  const bishop = by === "w" ? "B" : "b";
  for (const [df, dr] of ROOK_DIRS) {
    let nf = f + df, nr = r + dr;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const p = board[nr * 8 + nf];
      if (p) {
        if (p === rook || p === queen) return true;
        break;
      }
      nf += df;
      nr += dr;
    }
  }
  for (const [df, dr] of BISHOP_DIRS) {
    let nf = f + df, nr = r + dr;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const p = board[nr * 8 + nf];
      if (p) {
        if (p === bishop || p === queen) return true;
        break;
      }
      nf += df;
      nr += dr;
    }
  }
  return false;
}

function findKing(board: Board, side: Side): number | undefined {
  const king = side === "w" ? "K" : "k";
  for (let sq = 0; sq < 64; sq++) if (board[sq] === king) return sq;
  return undefined;
}

export class FenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FenError";
  }
}

/** Parse only the piece placement field of a FEN. Throws `FenError`. */
export function parsePlacement(placement: string): (string | null)[] {
  const rows = placement.split("/");
  if (rows.length !== 8) throw new FenError("FEN placement must have 8 ranks");
  const board: (string | null)[] = new Array(64).fill(null);
  rows.forEach((row, i) => {
    const rank = 7 - i;
    let file = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) {
        file += Number(ch);
      } else if (/[pnbrqkPNBRQK]/.test(ch)) {
        if (file > 7) throw new FenError(`Rank ${rank + 1} has too many squares`);
        board[rank * 8 + file] = ch;
        file++;
      } else {
        throw new FenError(`Invalid character "${ch}" in FEN placement`);
      }
    }
    if (file !== 8) throw new FenError(`Rank ${rank + 1} must have 8 squares`);
  });
  return board;
}

interface PositionInit {
  variant: VariantName;
  board: (string | null)[];
  turn: Side;
  castling: number[];
  epSquare: number | null;
  halfmoves: number;
  fullmoves: number;
  remainingChecks: { w: number; b: number } | null;
}

/** Immutable chess position with legal move generation for every supported variant. */
export class Position {
  readonly variant: VariantName;
  readonly board: ReadonlyArray<string | null>;
  readonly turn: Side;
  /** Rook squares that still have castling rights (both colors). */
  readonly castling: ReadonlyArray<number>;
  readonly epSquare: number | null;
  readonly halfmoves: number;
  readonly fullmoves: number;
  /** Three-check only: checks each side still has to deliver. */
  readonly remainingChecks: Readonly<{ w: number; b: number }> | null;

  private legalCache?: Move[];

  private constructor(init: PositionInit) {
    this.variant = init.variant;
    this.board = init.board;
    this.turn = init.turn;
    this.castling = init.castling;
    this.epSquare = init.epSquare;
    this.halfmoves = init.halfmoves;
    this.fullmoves = init.fullmoves;
    this.remainingChecks = init.remainingChecks;
  }

  static fromFen(fen: string, variant: VariantName = "standard"): Position {
    const parts = fen.trim().split(/\s+/);
    const board = parsePlacement(parts[0] ?? "");
    const turnField = parts[1] ?? "w";
    if (turnField !== "w" && turnField !== "b") throw new FenError("Side to move must be 'w' or 'b'");

    const castling: number[] = [];
    const castlingField = parts[2] ?? "-";
    if (castlingField !== "-" && variant !== "antichess" && variant !== "racingKings") {
      if (!/^[KQkqA-Ha-h]+$/.test(castlingField)) throw new FenError("Invalid castling field");
      for (const ch of castlingField) {
        const side = sideOf(ch);
        const backRank = side === "w" ? 0 : 7;
        const king = findKing(board, side);
        if (king === undefined || squareRank(king) !== backRank) continue;
        const rook = pieceCode(side, "r");
        const lower = ch.toLowerCase();
        let rookSq: number | undefined;
        if (lower === "k") {
          for (let f = 7; f > squareFile(king); f--) {
            if (board[backRank * 8 + f] === rook) { rookSq = backRank * 8 + f; break; }
          }
        } else if (lower === "q") {
          for (let f = 0; f < squareFile(king); f++) {
            if (board[backRank * 8 + f] === rook) { rookSq = backRank * 8 + f; break; }
          }
        } else {
          const sq = backRank * 8 + (lower.charCodeAt(0) - 97);
          if (board[sq] === rook) rookSq = sq;
        }
        if (rookSq !== undefined && !castling.includes(rookSq)) castling.push(rookSq);
      }
    }

    let epSquare: number | null = null;
    const epField = parts[3] ?? "-";
    if (epField !== "-") {
      const sq = parseSquare(epField);
      if (sq === undefined) throw new FenError("Invalid en passant square");
      epSquare = sq;
    }

    let rest = parts.slice(4);
    let remainingChecks: { w: number; b: number } | null = null;
    if (rest[0] && /^\d\+\d$/.test(rest[0])) {
      const [w, b] = rest[0].split("+").map(Number);
      remainingChecks = { w, b };
      rest = rest.slice(1);
    }
    const halfmoves = rest[0] !== undefined ? Number(rest[0]) : 0;
    const fullmoves = rest[1] !== undefined ? Number(rest[1]) : 1;
    if (!Number.isInteger(halfmoves) || halfmoves < 0) throw new FenError("Invalid halfmove clock");
    if (!Number.isInteger(fullmoves) || fullmoves < 1) throw new FenError("Invalid fullmove number");
    const given = rest[2]?.match(/^\+(\d)\+(\d)$/);
    if (given) remainingChecks = { w: Math.max(0, 3 - Number(given[1])), b: Math.max(0, 3 - Number(given[2])) };

    if (variant === "threeCheck") remainingChecks ??= { w: 3, b: 3 };
    else remainingChecks = null;

    return new Position({
      variant,
      board,
      turn: turnField,
      castling,
      epSquare,
      halfmoves,
      fullmoves,
      remainingChecks,
    });
  }

  /** FEN of this position (X-FEN castling for Chess960, `3+3` check counter for Three-check). */
  toFen(): string {
    const ranks: string[] = [];
    for (let r = 7; r >= 0; r--) {
      let row = "";
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (!p) {
          empty++;
        } else {
          if (empty) row += empty;
          empty = 0;
          row += p;
        }
      }
      if (empty) row += empty;
      ranks.push(row);
    }
    const parts = [ranks.join("/"), this.turn, this.castlingFen(), this.fenEpSquare()];
    if (this.remainingChecks) parts.push(`${this.remainingChecks.w}+${this.remainingChecks.b}`);
    parts.push(String(this.halfmoves), String(this.fullmoves));
    return parts.join(" ");
  }

  private castlingFen(): string {
    let out = "";
    for (const side of ["w", "b"] as Side[]) {
      const backRank = side === "w" ? 0 : 7;
      const king = findKing(this.board, side);
      if (king === undefined) continue;
      const rook = pieceCode(side, "r");
      const rights = this.castling
        .filter((sq) => squareRank(sq) === backRank)
        .sort((a, b) => b - a); // king side first
      for (const sq of rights) {
        const kingSide = squareFile(sq) > squareFile(king);
        let outermost = true;
        if (kingSide) {
          for (let f = squareFile(sq) + 1; f < 8; f++) if (this.board[backRank * 8 + f] === rook) outermost = false;
        } else {
          for (let f = 0; f < squareFile(sq); f++) if (this.board[backRank * 8 + f] === rook) outermost = false;
        }
        const ch = outermost ? (kingSide ? "k" : "q") : FILES[squareFile(sq)];
        out += side === "w" ? ch.toUpperCase() : ch;
      }
    }
    return out || "-";
  }

  /** En passant square, only when a capture is actually possible (as lichess does). */
  private fenEpSquare(): string {
    if (this.epSquare === null) return "-";
    const ep = this.epSquare;
    if (this.legalMoves().some((m) => m.to === ep && roleOf(this.board[m.from]!) === "p")) {
      return squareName(ep);
    }
    return "-";
  }

  pieceAt(sq: number): string | null {
    return this.board[sq] ?? null;
  }

  kingSquare(side: Side = this.turn): number | undefined {
    return findKing(this.board, side);
  }

  /** Is the side to move in check? */
  isCheck(): boolean {
    if (this.variant === "antichess") return false;
    const king = findKing(this.board, this.turn);
    return king !== undefined && isAttacked(this.board, king, opposite(this.turn));
  }

  isCastling(move: Move): boolean {
    const p = this.board[move.from];
    const t = this.board[move.to];
    return !!p && !!t && roleOf(p) === "k" && roleOf(t) === "r" && sideOf(p) === sideOf(t);
  }

  isCapture(move: Move): boolean {
    if (this.isCastling(move)) return false;
    if (this.board[move.to]) return true;
    const p = this.board[move.from];
    return !!p && roleOf(p) === "p" && move.to === this.epSquare && squareFile(move.from) !== squareFile(move.to);
  }

  /** Where the king lands when playing a castling move. */
  castlingTarget(move: Move): { king: number; rook: number } {
    const backRank = squareRank(move.from);
    const kingSide = squareFile(move.to) > squareFile(move.from);
    return { king: backRank * 8 + (kingSide ? 6 : 2), rook: backRank * 8 + (kingSide ? 5 : 3) };
  }

  private promotionRoles(): Role[] {
    return this.variant === "antichess" ? ["q", "r", "b", "n", "k"] : ["q", "r", "b", "n"];
  }

  private pseudoMoves(): Move[] {
    const moves: Move[] = [];
    const { board, turn } = this;
    const promotionRoles = this.promotionRoles();
    for (let sq = 0; sq < 64; sq++) {
      const piece = board[sq];
      if (!piece || sideOf(piece) !== turn) continue;
      const role = roleOf(piece);
      const f = sq & 7;
      const r = sq >> 3;
      const target = (to: number) => {
        const t = board[to];
        if (!t || sideOf(t) !== turn) moves.push({ from: sq, to });
      };
      if (role === "p") {
        const dir = turn === "w" ? 1 : -1;
        const lastRank = turn === "w" ? 7 : 0;
        const addPawn = (to: number) => {
          if (squareRank(to) === lastRank) {
            for (const promotion of promotionRoles) moves.push({ from: sq, to, promotion });
          } else {
            moves.push({ from: sq, to });
          }
        };
        const nr = r + dir;
        if (nr < 0 || nr > 7) continue;
        const fwd = nr * 8 + f;
        if (!board[fwd]) {
          addPawn(fwd);
          const doubleRank = turn === "w" ? r === 1 || (r === 0 && this.variant === "horde") : r === 6;
          const fwd2 = (r + 2 * dir) * 8 + f;
          if (doubleRank && !board[fwd2]) moves.push({ from: sq, to: fwd2 });
        }
        for (const df of [-1, 1]) {
          const nf = f + df;
          if (nf < 0 || nf > 7) continue;
          const to = nr * 8 + nf;
          const t = board[to];
          if (t && sideOf(t) !== turn) {
            addPawn(to);
          } else if (!t && to === this.epSquare) {
            const captured = board[r * 8 + nf];
            if (captured && captured === pieceCode(opposite(turn), "p")) moves.push({ from: sq, to });
          }
        }
      } else if (role === "n" || role === "k") {
        for (const [df, dr] of role === "n" ? KNIGHT : KING) {
          const nf = f + df, nr = r + dr;
          if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) target(nr * 8 + nf);
        }
      } else {
        const dirs = role === "r" ? ROOK_DIRS : role === "b" ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
        for (const [df, dr] of dirs) {
          let nf = f + df, nr = r + dr;
          while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
            const to = nr * 8 + nf;
            target(to);
            if (board[to]) break;
            nf += df;
            nr += dr;
          }
        }
      }
    }
    return moves;
  }

  /** Board after a move, without updating the rest of the state. */
  private boardAfter(move: Move): (string | null)[] {
    const board = this.board.slice();
    const piece = board[move.from]!;
    if (this.isCastling(move)) {
      const rook = board[move.to]!;
      const { king, rook: rookTo } = this.castlingTarget(move);
      board[move.from] = null;
      board[move.to] = null;
      board[king] = piece;
      board[rookTo] = rook;
      return board;
    }
    if (roleOf(piece) === "p" && move.to === this.epSquare && !board[move.to] && squareFile(move.from) !== squareFile(move.to)) {
      board[squareRank(move.from) * 8 + squareFile(move.to)] = null;
    }
    board[move.to] = move.promotion ? pieceCode(sideOf(piece), move.promotion) : piece;
    board[move.from] = null;
    return board;
  }

  private castlingMoves(): Move[] {
    if (this.variant === "antichess" || this.variant === "racingKings") return [];
    const king = findKing(this.board, this.turn);
    const backRank = this.turn === "w" ? 0 : 7;
    if (king === undefined || squareRank(king) !== backRank) return [];
    const opp = opposite(this.turn);
    const rook = pieceCode(this.turn, "r");
    const moves: Move[] = [];
    for (const rookSq of this.castling) {
      if (squareRank(rookSq) !== backRank || this.board[rookSq] !== rook) continue;
      const move = { from: king, to: rookSq };
      const { king: kingTo, rook: rookTo } = this.castlingTarget(move);
      const lo = Math.min(king, rookSq, kingTo, rookTo);
      const hi = Math.max(king, rookSq, kingTo, rookTo);
      let ok = true;
      for (let s = lo; s <= hi && ok; s++) {
        if (s !== king && s !== rookSq && this.board[s]) ok = false;
      }
      if (!ok) continue;
      const step = kingTo >= king ? 1 : -1;
      for (let s = king; ; s += step) {
        if (isAttacked(this.board, s, opp)) { ok = false; break; }
        if (s === kingTo) break;
      }
      if (!ok) continue;
      // A slider hidden behind the castling rook may attack the king's final square.
      if (isAttacked(this.boardAfter(move), kingTo, opp)) continue;
      moves.push(move);
    }
    return moves;
  }

  /** Game over by a variant-specific rule, checked before move generation. */
  variantOutcome(): Outcome | null {
    const { board, variant } = this;
    if (variant === "kingOfTheHill") {
      for (const sq of CENTER) {
        const p = board[sq];
        if (p && roleOf(p) === "k") return { winner: sideOf(p), reason: "kingOfTheHill" };
      }
    } else if (variant === "threeCheck" && this.remainingChecks) {
      if (this.remainingChecks.w <= 0) return { winner: "w", reason: "threeChecks" };
      if (this.remainingChecks.b <= 0) return { winner: "b", reason: "threeChecks" };
    } else if (variant === "antichess") {
      for (const side of ["w", "b"] as Side[]) {
        if (!board.some((p) => p && sideOf(p) === side)) return { winner: side, reason: "noPieces" };
      }
    } else if (variant === "horde") {
      if (!board.some((p) => p && sideOf(p) === "w")) return { winner: "b", reason: "hordeDestroyed" };
    } else if (variant === "racingKings") {
      const white = findKing(board, "w");
      const black = findKing(board, "b");
      const whiteHome = white !== undefined && squareRank(white) === 7;
      const blackHome = black !== undefined && squareRank(black) === 7;
      if (whiteHome && blackHome) return { winner: null, reason: "raceFinished" };
      if (blackHome) return { winner: "b", reason: "raceFinished" };
      if (whiteHome) {
        if (this.turn === "b" && black !== undefined) {
          // Black gets one last move to also reach the 8th rank (draw).
          const without = board.slice();
          without[black] = null;
          for (const [df, dr] of KING) {
            const nf = squareFile(black) + df, nr = squareRank(black) + dr;
            if (nf < 0 || nf > 7 || nr !== 7) continue;
            const to = nr * 8 + nf;
            const t = board[to];
            if (t && sideOf(t) === "b") continue;
            if (!isAttacked(without, to, "w")) return null;
          }
        }
        return { winner: "w", reason: "raceFinished" };
      }
    }
    return null;
  }

  /** All legal moves for the side to move. Castling is encoded as king → own rook. */
  legalMoves(): Move[] {
    if (this.legalCache) return this.legalCache;
    let result: Move[];
    if (this.variantOutcome()) {
      result = [];
    } else if (this.variant === "antichess") {
      const moves = this.pseudoMoves();
      const captures = moves.filter((m) => this.isCapture(m));
      result = captures.length ? captures : moves;
    } else {
      const opp = opposite(this.turn);
      const king = findKing(this.board, this.turn);
      result = [];
      for (const move of this.pseudoMoves()) {
        const after = this.boardAfter(move);
        if (king !== undefined) {
          const kingSq = move.from === king ? move.to : king;
          if (isAttacked(after, kingSq, opp)) continue;
        }
        if (this.variant === "racingKings") {
          const oppKing = findKing(after, opp);
          if (oppKing !== undefined && isAttacked(after, oppKing, this.turn)) continue;
        }
        result.push(move);
      }
      result.push(...this.castlingMoves());
    }
    this.legalCache = result;
    return result;
  }

  /** Legal destinations grouped by origin square. */
  legalMovesFrom(from: number): Move[] {
    return this.legalMoves().filter((m) => m.from === from);
  }

  /**
   * Normalize a user move (e.g. a king dragged two squares) into a legal move.
   * Returns `undefined` when illegal. Promotion defaults to none (caller must choose).
   */
  findMove(from: number, to: number, promotion?: Role): Move | undefined {
    const moves = this.legalMovesFrom(from);
    const direct = moves.find(
      (m) => m.to === to && (m.promotion ?? undefined) === (promotion ?? undefined) && !this.isCastling(m),
    );
    if (direct) return direct;
    // King onto its own rook, or onto the castling destination square.
    return moves.find(
      (m) =>
        this.isCastling(m) &&
        (m.to === to ||
          (this.castlingTarget(m).king === to && Math.abs(squareFile(to) - squareFile(from)) >= 2)),
    );
  }

  /** Squares a piece on `from` can be moved to by a user (includes castling king squares). */
  destinations(from: number): number[] {
    const out = new Set<number>();
    for (const m of this.legalMovesFrom(from)) {
      out.add(m.to);
      if (this.isCastling(m)) {
        const kingTo = this.castlingTarget(m).king;
        if (Math.abs(squareFile(kingTo) - squareFile(from)) >= 2) out.add(kingTo);
      }
    }
    return [...out];
  }

  /** Play a move (assumed legal) and return the new position. */
  play(move: Move): Position {
    const piece = this.board[move.from];
    if (!piece) throw new Error(`No piece on ${squareName(move.from)}`);
    const role = roleOf(piece);
    const side = this.turn;
    const castle = this.isCastling(move);
    const capture = this.isCapture(move);
    const board = this.boardAfter(move);
    const backRank = side === "w" ? 0 : 7;
    const castling = this.castling.filter((sq) => {
      if (sq === move.from || sq === move.to) return false;
      if ((role === "k" || castle) && squareRank(sq) === backRank) return false;
      return true;
    });
    let epSquare: number | null = null;
    if (role === "p" && Math.abs(move.to - move.from) === 16 && (squareRank(move.from) === 1 || squareRank(move.from) === 6)) {
      epSquare = (move.from + move.to) / 2;
    }
    const next = new Position({
      variant: this.variant,
      board,
      turn: opposite(side),
      castling,
      epSquare,
      halfmoves: role === "p" || capture ? 0 : this.halfmoves + 1,
      fullmoves: side === "b" ? this.fullmoves + 1 : this.fullmoves,
      remainingChecks: this.remainingChecks ? { ...this.remainingChecks } : null,
    });
    if (next.remainingChecks && next.isCheck()) {
      (next.remainingChecks as { w: number; b: number })[side] -= 1;
      next.legalCache = undefined;
    }
    return next;
  }

  /** Final result if the game is over, otherwise `null`. */
  outcome(): Outcome | null {
    const variantEnd = this.variantOutcome();
    if (variantEnd) return variantEnd;
    if (this.legalMoves().length === 0) {
      if (this.variant === "antichess") return { winner: this.turn, reason: "stalemate" };
      if (this.isCheck()) return { winner: opposite(this.turn), reason: "checkmate" };
      return { winner: null, reason: "stalemate" };
    }
    if (this.isInsufficientMaterial()) return { winner: null, reason: "insufficientMaterial" };
    return null;
  }

  isCheckmate(): boolean {
    return this.outcome()?.reason === "checkmate";
  }

  private isInsufficientMaterial(): boolean {
    const pieces = this.board.filter((p): p is string => !!p);
    if (this.variant === "threeCheck") return pieces.every((p) => roleOf(p) === "k");
    if (this.variant !== "standard" && this.variant !== "chess960") return false;
    const others = pieces.filter((p) => roleOf(p) !== "k");
    if (others.length === 0) return true;
    if (others.some((p) => "pqr".includes(roleOf(p)))) return false;
    if (others.length === 1) return true; // lone minor piece
    // Only bishops, all on the same square color.
    if (others.every((p) => roleOf(p) === "b")) {
      const colors = new Set<number>();
      this.board.forEach((p, sq) => {
        if (p && roleOf(p) === "b") colors.add((squareFile(sq) + squareRank(sq)) % 2);
      });
      return colors.size === 1;
    }
    return false;
  }

  /** Count leaf nodes (move generator self-test). */
  perft(depth: number): number {
    if (depth === 0) return 1;
    const moves = this.legalMoves();
    if (depth === 1) return moves.length;
    let n = 0;
    for (const m of moves) n += this.play(m).perft(depth - 1);
    return n;
  }
}
