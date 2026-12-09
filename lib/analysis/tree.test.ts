import { describe, expect, it } from "vitest";
import { GameTree, PgnError } from "./tree";

describe("GameTree", () => {
  it("adds moves, reuses existing children and keeps variations", () => {
    const tree = new GameTree();
    const e4 = tree.addMove("root", "e4")!;
    expect(tree.addMove("root", "e2e4")).toBe(e4);
    const d4 = tree.addMove("root", "d4")!;
    expect(tree.root.children.map((c) => c.move!.san)).toEqual(["e4", "d4"]);
    expect(tree.isMainline(e4.id)).toBe(true);
    expect(tree.isMainline(d4.id)).toBe(false);
    tree.promote(d4.id);
    expect(tree.root.children[0]).toBe(d4);
    tree.delete(e4.id);
    expect(tree.root.children).toEqual([d4]);
    expect(tree.get(e4.id)).toBeUndefined();
  });

  it("rejects illegal moves", () => {
    const tree = new GameTree();
    expect(tree.addMove("root", "e5")).toBeUndefined();
  });

  it("writes PGN with variations, comments, NAGs and shapes", () => {
    const tree = new GameTree();
    const e4 = tree.addMove("root", "e4")!;
    const e5 = tree.addMove(e4.id, "e5")!;
    const c5 = tree.addMove(e4.id, "c5")!;
    tree.addMove(c5.id, "Nf3");
    const nf3 = tree.addMove(e5.id, "Nf3")!;
    tree.setComment(e5.id, "Open game");
    tree.setNags(nf3.id, [1]);
    tree.setShapes(nf3.id, [{ from: "f3", to: "e5", color: "red" }, { from: "e5" }]);
    expect(tree.toPgn()).toBe(
      '[Result "*"]\n\n1. e4 e5 { Open game } (1... c5 2. Nf3) 2. Nf3 $1 { [%csl Ge5] [%cal Rf3e5] } *\n',
    );
  });

  it("round-trips a PGN with nested variations", () => {
    const pgn = `[Event "Test"]
[Site "?"]

1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 {Main} Nc6!? 3. Bb5 a6 *`;
    const tree = GameTree.fromPgn(pgn);
    expect(tree.headers.Event).toBe("Test");
    expect(tree.mainline().map((n) => n.move?.san ?? "").join(" ").trim()).toBe("e4 e5 Nf3 Nc6 Bb5 a6");
    const again = GameTree.fromPgn(tree.toPgn());
    expect(again.toPgn()).toBe(tree.toPgn());
    expect(tree.toPgn()).toContain("(1... c5 2. Nf3 (2. c3 d5) 2... d6)");
    expect(tree.toPgn()).toContain("Nc6 $5");
  });

  it("parses lichess shapes and clock comments", () => {
    const tree = GameTree.fromPgn("1. e4 { [%clk 0:03:00] [%cal Ge2e4,Rd2d4] [%csl Yd5] good } *");
    const e4 = tree.root.children[0];
    expect(e4.shapes).toEqual([
      { from: "e2", to: "e4", color: "green" },
      { from: "d2", to: "d4", color: "red" },
      { from: "d5", color: "yellow" },
    ]);
    expect(e4.comment).toBe("[%clk 0:03:00] good");
  });

  it("supports Chess960 and other variants from headers", () => {
    const tree = GameTree.fromPgn(`[Variant "Chess960"]
[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1"]

1. g3 g6 2. f4 *`);
    expect(tree.variant).toBe("chess960");
    expect(tree.mainline()).toHaveLength(4);
    expect(tree.toPgn()).toContain('[Variant "Chess960"]');
    expect(tree.toPgn()).toContain('[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1"]');

    const koth = GameTree.fromPgn(`[Variant "King of the Hill"]\n\n1. e4 e5 2. Ke2 *`);
    expect(koth.variant).toBe("kingOfTheHill");
  });

  it("throws a readable error for illegal PGN moves", () => {
    expect(() => GameTree.fromPgn("1. e4 e4 *")).toThrow(PgnError);
  });

  it("handles 0-0 castling and black-to-move starting positions", () => {
    const tree = GameTree.fromPgn(`[FEN "r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1"]\n\n1... 0-0-0 2. 0-0 *`);
    expect(tree.mainline().slice(1).map((n) => n.move!.san)).toEqual(["O-O-O", "O-O"]);
    expect(tree.toPgn()).toContain("1... O-O-O 2. O-O");
  });
});
