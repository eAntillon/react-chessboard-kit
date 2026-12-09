import type { Orientation } from "../types";

/** Display column/row (0,0 = top-left as seen by the user) → square index (a1 = 0). */
export function displayToSquare(col: number, row: number, orientation: Orientation): number {
  return orientation === "white" ? (7 - row) * 8 + col : row * 8 + (7 - col);
}

export function squareToDisplay(sq: number, orientation: Orientation): [col: number, row: number] {
  const file = sq & 7;
  const rank = sq >> 3;
  return orientation === "white" ? [file, 7 - rank] : [7 - file, rank];
}

/** Pair pieces that disappeared with identical pieces that appeared, for move animations. */
export function computeAnimations(
  prev: ReadonlyArray<string | null>,
  next: ReadonlyArray<string | null>,
): Array<{ from: number; to: number }> {
  const appeared: number[] = [];
  const vanished: number[] = [];
  for (let sq = 0; sq < 64; sq++) {
    if (next[sq] && next[sq] !== prev[sq]) appeared.push(sq);
    if (prev[sq] && prev[sq] !== next[sq]) vanished.push(sq);
  }
  if (appeared.length > 8) return []; // a whole new position: just show it
  const used = new Set<number>();
  const plan: Array<{ from: number; to: number }> = [];
  for (const to of appeared) {
    let best = -1;
    let bestDistance = Infinity;
    for (const from of vanished) {
      if (used.has(from) || prev[from] !== next[to]) continue;
      const d = Math.hypot((from & 7) - (to & 7), (from >> 3) - (to >> 3));
      if (d < bestDistance) {
        bestDistance = d;
        best = from;
      }
    }
    if (best >= 0) {
      used.add(best);
      plan.push({ from: best, to });
    }
  }
  return plan;
}
