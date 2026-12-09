import { describe, expect, it } from "vitest";
import { Position } from "./position";
import type { VariantName } from "./types";

// Reference node counts. Sources: chessprogramming.org "Perft Results" and
// "Chess960 Perft Results", plus lichess/python-chess variant perft suites.
type Case = [name: string, fen: string, counts: number[]];

const standard: Case[] = [
  ["start", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", [20, 400, 8902, 197281]],
  ["kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -", [48, 2039, 97862]],
  ["pos-3", "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -", [14, 191, 2812, 43238]],
  ["pos-4", "r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ -", [6, 264, 9467]],
  ["pos-5", "rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -", [44, 1486, 62379]],
  ["pos-6", "r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - -", [46, 2079, 89890]],
  ["align-diag-1", "3R4/8/q4k2/2B5/1NK5/3b4/8/8 w - -", [4, 125, 2854]],
  ["align-diag-2", "2Nq4/2K5/1b6/8/7R/3k4/7P/8 w - -", [3, 81, 1217]],
  ["align-horizontal", "5R2/2P5/8/4k3/8/3rK2r/8/8 w - -", [2, 56, 1030]],
  ["align-ep", "8/8/8/1k6/3Pp3/8/8/4KQ2 b - d3", [6, 121, 711]],
  ["align-ep-pinned", "1b1k4/8/8/1rPpK3/8/8/8/8 w - d6", [5, 100, 555]],
  ["ep-unrelated-check", "rnbqk1nr/bb3p1p/1q2r3/2pPp3/3P4/7P/1PP1NpPP/R1BQKBNR w KQkq c6", [2, 92, 2528]],
  ["gotta-love-perft-1", "8/ppp3p1/8/8/3p4/5Q2/1ppp2K1/brk4n w - -", [27, 390, 9354]],
  ["gotta-love-perft-2", "8/6kR/8/8/8/bq6/1rqqqqqq/K1nqnbrq b - -", [7, 52, 4593]],
  ["asymmetrical-and-king-on-h", "r2r3k/p7/3p4/8/8/P6P/8/R3K2R b KQq -", [14, 206, 3672, 64639]],
];

const chess960: Case[] = [
  ["xfen-00", "r1k1r2q/p1ppp1pp/8/8/8/8/P1PPP1PP/R1K1R2Q w KQkq -", [23, 522, 12333]],
  ["xfen-01", "r1k2r1q/p1ppp1pp/8/8/8/8/P1PPP1PP/R1K2R1Q w KQkq -", [28, 738, 20218]],
  ["xfen-02", "8/8/8/4B2b/6nN/8/5P2/2R1K2k w Q -", [34, 318, 9002]],
  ["xfen-03", "2r5/8/8/8/8/8/6PP/k2KR3 w K -", [17, 242, 3931, 57700]],
  ["xfen-04", "4r3/3k4/8/8/8/8/6PP/qR1K1R2 w KQ -", [19, 628, 12858]],
  ["960-0", "bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf -", [21, 528, 12189]],
  ["960-40", "nnq1brkr/pp1pppp1/8/2p4P/8/5K2/PPPbPP1P/NNQBBR1R w hf -", [0, 0, 18263]],
  ["960-80", "bnnbrkr1/ppp2p1p/5q2/3pp1p1/4P3/1N4P1/PPPPRP1P/BN1B1KRQ w Gge -", [0, 0, 27228]],
  ["960-120", "n1rbbnkr/1p1pp1pp/p7/2p1qp2/1B3P2/3P4/PPP1P1PP/NQRB1NKR w HChc -", [0, 0, 21595]],
  ["960-280", "nrkb1nrq/p2pp1pp/1pp2p2/7b/6PP/5P2/PPPPP2N/NRKBB1RQ w GBgb -", [0, 0, 11152]],
  ["960-320", "bnrbqkr1/ppp2pp1/6n1/3pp2p/1P6/2N3N1/P1PPPPPP/B1RBQRK1 w gc -", [0, 0, 17345]],
  ["960-440", "r1nbbqkr/pppppp1p/8/8/1n3Pp1/3N1QP1/PPPPP2P/RN1BB1KR w HAha -", [0, 0, 25431]],
  ["960-600", "rqnbbkrn/p1p1pppp/3p4/1p5B/8/1P1NP3/P1PP1PPP/RQ2BKRN w GAga -", [0, 0, 18382]],
  ["960-760", "rknbb1rq/p1pn1ppp/4p3/1p1p4/2P5/1P2N1P1/P2PPP1P/RKNBB1RQ w GAga -", [0, 0, 24798]],
  ["960-800", "brkbqnrn/2pp1ppp/8/1p2p3/Pp2N3/8/2PPPPPP/BRKBQNR1 w GBgb -", [0, 0, 25308]],
  ["960-920", "rkr1bqnn/1ppp1p1p/p5p1/4p3/3PP2b/2P2P2/PP4PP/RKRBBQNN w CAca -", [0, 0, 32006]],
];

const variants: Array<[VariantName, ...Case]> = [
  ["threeCheck", "3check-kiwipete", "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 1+1", [48, 2039, 97848]],
  ["threeCheck", "3check-castling", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 1+1", [26, 562, 13410]],
  ["antichess", "antichess-start", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - -", [20, 400, 8067, 153299]],
  ["antichess", "a-pawn-vs-b-pawn", "8/1p6/8/8/8/8/P7/8 w - -", [2, 4, 4, 3, 1, 0]],
  ["antichess", "a-pawn-vs-c-pawn", "8/2p5/8/8/8/8/P7/8 w - -", [2, 4, 4, 4, 4, 4, 4, 4, 12, 36, 312, 2557]],
  ["horde", "horde-start", "rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq -", [8, 128, 1274, 23310]],
  ["horde", "horde-open-flank", "4k3/pp4q1/3P2p1/8/P3PP2/PPP2r2/PPP5/PPPP4 b - -", [30, 241, 6633, 56539]],
  ["horde", "horde-en-passant", "k7/5p2/4p2P/3p2P1/2p2P2/1p2P2P/p2P2P1/2P2P2 w - -", [13, 172, 2205, 33781]],
  ["racingKings", "racingkings-start", "8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - -", [21, 421, 11264]],
  ["racingKings", "occupied-goal", "4brn1/2K2k2/8/8/8/8/8/8 w - -", [6, 33, 178, 3151, 12981]],
  ["racingKings", "near-discovered-check", "8/8/1rk4K/8/8/8/2bnNBR1/qrbnNBRQ b - -", [36, 697, 26592]],
];

function check(variant: VariantName, fen: string, counts: number[]) {
  const pos = Position.fromFen(fen, variant);
  counts.forEach((expected, i) => {
    if (expected === 0 && i < counts.length - 1) return; // depth not listed
    expect(pos.perft(i + 1), `depth ${i + 1}`).toBe(expected);
  });
}

describe("perft: standard", () => {
  for (const [name, fen, counts] of standard) it(name, () => check("standard", fen, counts));
});

describe("perft: chess960 (X-FEN / Shredder-FEN castling)", () => {
  for (const [name, fen, counts] of chess960) it(name, () => check("chess960", fen, counts));
});

describe("perft: variants", () => {
  for (const [variant, name, fen, counts] of variants) it(`${variant} ${name}`, () => check(variant, fen, counts));
});
