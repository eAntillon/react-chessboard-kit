/** Side to move, as written in FEN. */
export type Side = "w" | "b";

/** Piece role, as written in FEN (lowercase). */
export type Role = "p" | "n" | "b" | "r" | "q" | "k";

/** Supported rule sets. */
export type VariantName =
  | "standard"
  | "chess960"
  | "kingOfTheHill"
  | "threeCheck"
  | "antichess"
  | "horde"
  | "racingKings";

/**
 * A move in square indices (a1 = 0 ... h8 = 63).
 * Castling is encoded internally as "king takes own rook" (the Chess960
 * convention), which is unambiguous for every variant.
 */
export interface Move {
  from: number;
  to: number;
  promotion?: Role;
}

export type OutcomeReason =
  | "checkmate"
  | "stalemate"
  | "insufficientMaterial"
  | "kingOfTheHill"
  | "threeChecks"
  | "raceFinished"
  | "noPieces"
  | "hordeDestroyed";

export interface Outcome {
  /** `null` means draw. */
  winner: Side | null;
  reason: OutcomeReason;
}
