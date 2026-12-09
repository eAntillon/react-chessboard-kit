import { describe, expect, it } from "vitest";
import { Position, parseSquare } from "./position";
import { makeSan, makeUci, parseSan } from "./san";
import { STANDARD_FEN, VARIANTS, chess960Fen, variantFromPgnTag } from "./variants";

const sq = (name: string) => parseSquare(name)!;

function playSans(fen: string, sans: string[], variant: Parameters<typeof Position.fromFen>[1] = "standard") {
  let pos = Position.fromFen(fen, variant);
  const out: string[] = [];
  for (const san of sans) {
    const move = parseSan(pos, san);
    expect(move, `move ${san} in ${pos.toFen()}`).toBeDefined();
    out.push(makeSan(pos, move!));
    pos = pos.play(move!);
  }
  return { pos, out };
}

describe("FEN", () => {
  it("round-trips the start position", () => {
    expect(Position.fromFen(STANDARD_FEN).toFen()).toBe(STANDARD_FEN);
  });

  it("only writes the en passant square when a capture is possible", () => {
    const { pos } = playSans(STANDARD_FEN, ["e4"]);
    expect(pos.toFen()).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
    const { pos: pos2 } = playSans(STANDARD_FEN, ["e4", "a6", "e5", "d5"]);
    expect(pos2.toFen()).toContain(" w KQkq d6 0 3");
  });

  it("rejects malformed FEN", () => {
    expect(() => Position.fromFen("8/8/8 w - - 0 1")).toThrow();
    expect(() => Position.fromFen("rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")).toThrow();
    expect(() => Position.fromFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1")).toThrow();
  });

  it("keeps the three-check counter", () => {
    const fen = VARIANTS.threeCheck.startFen;
    expect(Position.fromFen(fen, "threeCheck").toFen()).toBe(fen);
    const { pos } = playSans(fen, ["e4", "e5", "Bb5", "Nc6", "Bxc6", "dxc6"], "threeCheck");
    expect(pos.remainingChecks).toEqual({ w: 3, b: 3 });
    const { pos: p2 } = playSans(fen, ["e4", "f6", "Qh5+"], "threeCheck");
    expect(p2.remainingChecks).toEqual({ w: 2, b: 3 });
    expect(p2.toFen()).toContain(" 2+3 ");
  });
});

describe("SAN", () => {
  it("disambiguates, captures, promotes and marks checks", () => {
    const { out } = playSans(STANDARD_FEN, ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6", "dxc6", "O-O"]);
    expect(out).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6", "dxc6", "O-O"]);
    const rooks = Position.fromFen("4k3/8/8/8/8/8/4K3/R6R w - - 0 1");
    expect(parseSan(rooks, "Rd1")).toBeUndefined(); // ambiguous
    expect(makeSan(rooks, parseSan(rooks, "Rad1")!)).toBe("Rad1");
    expect(makeSan(rooks, parseSan(rooks, "Ra1d1")!)).toBe("Rad1"); // overspecified input
    const blocked = Position.fromFen("4k3/8/8/8/8/8/8/R3K2R w - - 0 1");
    expect(makeSan(blocked, parseSan(blocked, "Rd1")!)).toBe("Rd1"); // h1 rook is blocked by the king
    const promo = Position.fromFen("8/P7/8/8/8/8/8/k6K w - - 0 1");
    expect(makeSan(promo, parseSan(promo, "a8=Q")!)).toBe("a8=Q+");
    expect(parseSan(promo, "a8Q")).toEqual(parseSan(promo, "a8=Q"));
  });

  it("detects checkmate", () => {
    const { out, pos } = playSans(STANDARD_FEN, ["f3", "e5", "g4", "Qh4"]);
    expect(out.at(-1)).toBe("Qh4#");
    expect(pos.outcome()).toEqual({ winner: "b", reason: "checkmate" });
  });

  it("accepts UCI and castling written as 0-0 or king → rook", () => {
    const pos = Position.fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    const a = parseSan(pos, "0-0");
    const b = parseSan(pos, "e1g1");
    const c = parseSan(pos, "e1h1");
    expect(a).toEqual(b);
    expect(a).toEqual(c);
    expect(makeUci(pos, a!)).toBe("e1g1");
    expect(makeUci(Position.fromFen(pos.toFen(), "chess960"), a!)).toBe("e1h1");
  });

  it("returns undefined for illegal or ambiguous input", () => {
    const pos = Position.fromFen(STANDARD_FEN);
    expect(parseSan(pos, "e5")).toBeUndefined();
    expect(parseSan(pos, "Nd2")).toBeUndefined();
    const two = Position.fromFen("4k3/8/8/8/8/8/8/R3K2R w - - 0 1");
    expect(parseSan(two, "Rf1")).toBeDefined();
    expect(parseSan(Position.fromFen("4k3/8/8/8/8/8/8/R2K3R w - - 0 1"), "Rd1")).toBeUndefined();
  });
});

describe("castling", () => {
  it("lets the user castle by dragging the king two squares or onto the rook", () => {
    const pos = Position.fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    expect(pos.findMove(sq("e1"), sq("g1"))).toEqual({ from: sq("e1"), to: sq("h1") });
    expect(pos.findMove(sq("e1"), sq("c1"))).toEqual({ from: sq("e1"), to: sq("a1") });
    expect(pos.destinations(sq("e1")).sort()).toEqual(
      ["a1", "c1", "d1", "d2", "e2", "f1", "f2", "g1", "h1"].map(sq).sort(),
    );
    const after = pos.play(pos.findMove(sq("e1"), sq("g1"))!);
    expect(after.toFen()).toBe("r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1");
  });

  it("prefers a normal king step over castling in Chess960", () => {
    // King f1, rook h1: f1→g1 is a plain king move, f1→h1 castles.
    const pos = Position.fromFen("4k3/8/8/8/8/8/8/5K1R w K - 0 1", "chess960");
    expect(pos.isCastling(pos.findMove(sq("f1"), sq("g1"))!)).toBe(false);
    expect(pos.isCastling(pos.findMove(sq("f1"), sq("h1"))!)).toBe(true);
  });
});

describe("Chess960 castling through the analysis tree", () => {
  it("records castling, not a plain king step, when the king lands next to its start square", () => {
    const pos = Position.fromFen("4k3/8/8/8/8/8/8/5K1R w K - 0 1", "chess960");
    const castle = pos.findMove(sq("f1"), sq("h1"))!;
    expect(makeUci(pos, castle)).toBe("f1h1");
    const std = Position.fromFen("4k3/8/8/8/8/8/8/5K1R w K - 0 1", "standard");
    expect(makeUci(std, std.findMove(sq("f1"), sq("h1"))!)).toBe("f1h1"); // g1 would be ambiguous
    expect(parseSan(pos, "f1h1")).toEqual(castle);
  });
});

describe("Chess960", () => {
  it("generates the 960 start positions (518 is standard)", () => {
    expect(chess960Fen(518)).toBe(STANDARD_FEN);
    expect(chess960Fen(0)).toBe("bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1");
    const all = new Set(Array.from({ length: 960 }, (_, i) => chess960Fen(i)));
    expect(all.size).toBe(960);
    for (const fen of all) {
      const back = fen.split(" ")[0].split("/")[7];
      const k = back.indexOf("K");
      expect(back.indexOf("R")).toBeLessThan(k);
      expect(back.lastIndexOf("R")).toBeGreaterThan(k);
      const bishops = [...back].flatMap((c, i) => (c === "B" ? [i % 2] : []));
      expect(bishops.sort()).toEqual([0, 1]);
      expect(Position.fromFen(fen, "chess960").legalMoves().length).toBeGreaterThan(0);
    }
  });
});

describe("variant outcomes", () => {
  it("king of the hill", () => {
    const { pos, out } = playSans("4k3/8/8/8/8/4K3/8/8 w - - 0 1", ["Kd4"], "kingOfTheHill");
    expect(out).toEqual(["Kd4"]);
    expect(pos.outcome()).toEqual({ winner: "w", reason: "kingOfTheHill" });
    expect(pos.legalMoves()).toHaveLength(0);
  });

  it("three-check", () => {
    const pos = Position.fromFen("4k3/8/8/8/8/8/8/4K2R w K - 1+3 0 1", "threeCheck");
    const after = pos.play(parseSan(pos, "Rh8+")!);
    expect(after.outcome()).toEqual({ winner: "w", reason: "threeChecks" });
  });

  it("antichess: captures are forced, losing all pieces wins", () => {
    const { pos } = playSans(VARIANTS.antichess.startFen, ["e3", "b5"], "antichess");
    expect(pos.legalMoves().every((m) => pos.isCapture(m))).toBe(true);
    const last = Position.fromFen("8/8/8/8/8/8/1p6/R7 b - - 0 1", "antichess");
    const after = last.play(parseSan(last, "bxa1=Q")!);
    expect(after.outcome()).toEqual({ winner: "w", reason: "noPieces" });
  });

  it("racing kings: no checks allowed and black may draw by catching up", () => {
    const pos = Position.fromFen(VARIANTS.racingKings.startFen, "racingKings");
    expect(pos.legalMoves().some((m) => pos.play(m).isCheck())).toBe(false);
    const tooFar = Position.fromFen("7K/8/k7/8/8/8/8/8 b - - 0 1", "racingKings");
    expect(tooFar.outcome()).toEqual({ winner: "w", reason: "raceFinished" });
    const race = Position.fromFen("7K/k7/8/8/8/8/8/8 b - - 0 1", "racingKings");
    expect(race.outcome()).toBeNull();
    expect(race.play(parseSan(race, "Ka8")!).outcome()).toEqual({ winner: null, reason: "raceFinished" });
    expect(race.play(parseSan(race, "Kb6")!).outcome()).toEqual({ winner: "w", reason: "raceFinished" });
  });

  it("horde: black wins by destroying the horde", () => {
    const pos = Position.fromFen("4k3/8/8/8/8/8/8/3P4 b - - 0 1", "horde");
    expect(pos.outcome()).toBeNull();
    const done = Position.fromFen("4k3/8/8/8/8/8/8/3q4 w - - 0 1", "horde");
    expect(done.outcome()).toEqual({ winner: "b", reason: "hordeDestroyed" });
  });

  it("insufficient material", () => {
    expect(Position.fromFen("8/8/4k3/8/8/2B5/8/4K3 w - - 0 1").outcome()?.reason).toBe("insufficientMaterial");
    expect(Position.fromFen("8/8/4k3/8/8/2R5/8/4K3 w - - 0 1").outcome()).toBeNull();
  });
});

describe("PGN variant tag", () => {
  it("maps common names", () => {
    expect(variantFromPgnTag("Chess960")).toBe("chess960");
    expect(variantFromPgnTag("Fischerandom")).toBe("chess960");
    expect(variantFromPgnTag("King of the Hill")).toBe("kingOfTheHill");
    expect(variantFromPgnTag("Three-check")).toBe("threeCheck");
    expect(variantFromPgnTag("Racing Kings")).toBe("racingKings");
    expect(variantFromPgnTag(undefined)).toBe("standard");
  });
});
