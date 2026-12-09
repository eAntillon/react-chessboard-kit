import { describe, expect, it } from "vitest";
import type { VariantName } from "../chess/types";
import { STANDARD_FEN, VARIANTS } from "../chess/variants";
import { describeMove, describePosition } from "./describe";
import { normalizeTranscript, parseVoiceCommand } from "./parse";

const sanOf = (text: string, fen = STANDARD_FEN, variant: VariantName = "standard") => {
  const cmd = parseVoiceCommand(text, fen, variant);
  return cmd.type === "move" ? cmd.san : cmd.type;
};

const ITALIAN = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";

describe("parseVoiceCommand: Spanish", () => {
  it("understands spoken letters and numbers", () => {
    expect(sanOf("caballo efe tres")).toBe("Nf3");
    expect(sanOf("Caballo F3")).toBe("Nf3");
    expect(sanOf("peón e cuatro")).toBe("e4");
    expect(sanOf("e 4")).toBe("e4");
    expect(sanOf("de cuatro")).toBe("d4");
    expect(sanOf("caballo de g1 a f3")).toBe("Nf3");
  });

  it("prefers the pawn when only a square is said (like SAN)", () => {
    expect(sanOf("f3")).toBe("f3");
    expect(sanOf("caballo f3")).toBe("Nf3");
  });

  it("captures, castling and promotion", () => {
    expect(sanOf("enroque corto", ITALIAN)).toBe("O-O");
    expect(sanOf("alfil toma f7", ITALIAN)).toBe("Bxf7+");
    const promo = "8/P7/8/8/8/8/8/k6K w - - 0 1";
    expect(sanOf("a ocho corona dama", promo)).toBe("a8=Q+");
    expect(sanOf("a8 caballo", promo)).toBe("a8=N");
    expect(sanOf("a ocho", promo)).toBe("a8=Q+");
  });

  it("reports ambiguity and illegal moves", () => {
    const rooks = "4k3/8/8/8/8/8/4K3/R6R w - - 0 1";
    const amb = parseVoiceCommand("torre d1", rooks);
    expect(amb.type).toBe("ambiguous");
    expect(amb.type === "ambiguous" && amb.options.sort()).toEqual(["Rad1", "Rhd1"]);
    expect(sanOf("torre alfa d1", rooks)).toBe("Rad1");
    expect(parseVoiceCommand("caballo e5", STANDARD_FEN).type).toBe("illegal");
  });

  it("navigation and information commands", () => {
    expect(parseVoiceCommand("atrás", STANDARD_FEN).type).toBe("previous");
    expect(parseVoiceCommand("siguiente", STANDARD_FEN).type).toBe("next");
    expect(parseVoiceCommand("gira el tablero", STANDARD_FEN).type).toBe("flip");
    expect(parseVoiceCommand("describe la posición", STANDARD_FEN).type).toBe("describe");
    expect(parseVoiceCommand("¿Qué hay en e cuatro?", STANDARD_FEN)).toEqual({ type: "square", square: "e4" });
    expect(parseVoiceCommand("deja de escuchar", STANDARD_FEN).type).toBe("stop");
    expect(parseVoiceCommand("hola", STANDARD_FEN).type).toBe("unknown");
  });
});

describe("parseVoiceCommand: English", () => {
  it("moves", () => {
    expect(sanOf("knight to f3")).toBe("Nf3");
    expect(sanOf("e two e four")).toBe("e4");
    expect(sanOf("echo four")).toBe("e4");
    expect(sanOf("castle kingside", ITALIAN)).toBe("O-O");
    expect(sanOf("bishop takes f7", ITALIAN)).toBe("Bxf7+");
  });

  it("does not read 'to' as a rank before another square", () => {
    const pos = "4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1"; // knights b1 and f1 both reach d2
    expect(sanOf("knight b to d2", pos)).toBe("Nbd2");
  });

  it("commands", () => {
    expect(parseVoiceCommand("go back", STANDARD_FEN).type).toBe("previous");
    expect(parseVoiceCommand("flip the board", STANDARD_FEN).type).toBe("flip");
    expect(parseVoiceCommand("what's on d1", STANDARD_FEN)).toEqual({ type: "square", square: "d1" });
    expect(parseVoiceCommand("legal moves", STANDARD_FEN).type).toBe("legalMoves");
  });

  it("works for variants", () => {
    const anti = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b - - 0 1";
    expect(parseVoiceCommand("b5", anti, "antichess").type).toBe("move");
    const racing = VARIANTS.racingKings.startFen;
    expect(sanOf("king h3", racing, "racingKings")).toBe("Kh3");
    expect(sanOf("knight c3", racing, "racingKings")).toBe("illegal");
    expect(sanOf("knight c3", racing)).toBe("Nc3+"); // legal (with check) in standard rules // would give check, which Racing Kings forbids
  });
});

describe("spoken descriptions", () => {
  it("describes moves", () => {
    expect(describeMove("Nxf3+", "es")).toBe("Caballo toma f3, jaque");
    expect(describeMove("Nxf3+", "en")).toBe("Knight takes f3, check");
    expect(describeMove("O-O", "es")).toBe("Enroque corto");
    expect(describeMove("e8=Q#", "es")).toBe("E8 corona dama, jaque mate");
    expect(describeMove("Nbd7", "en")).toBe("Knight b d7");
  });

  it("describes positions", () => {
    const text = describePosition(STANDARD_FEN, "standard", "es");
    expect(text).toContain("Blancas: rey en e1; dama en d1; torres en a1 y h1");
    expect(text).toContain("Juegan las blancas.");
    expect(describePosition(VARIANTS.threeCheck.startFen, "threeCheck", "en")).toContain("Checks left: White 3, Black 3.");
  });

  it("normalizes accents and punctuation", () => {
    expect(normalizeTranscript("¡Peón á  E-4!")).toBe("peon a e 4");
  });
});
