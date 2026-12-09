import type { VariantName } from "./types";

export const STANDARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export interface VariantInfo {
  name: VariantName;
  /** English display name (also used in the PGN `Variant` tag). */
  title: string;
  /** Spanish display name. */
  titleEs: string;
  startFen: string;
}

export const VARIANTS: Record<VariantName, VariantInfo> = {
  standard: { name: "standard", title: "Standard", titleEs: "Estándar", startFen: STANDARD_FEN },
  chess960: { name: "chess960", title: "Chess960", titleEs: "Ajedrez 960", startFen: STANDARD_FEN },
  kingOfTheHill: {
    name: "kingOfTheHill",
    title: "King of the Hill",
    titleEs: "Rey de la colina",
    startFen: STANDARD_FEN,
  },
  threeCheck: {
    name: "threeCheck",
    title: "Three-check",
    titleEs: "Tres jaques",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 3+3 0 1",
  },
  antichess: {
    name: "antichess",
    title: "Antichess",
    titleEs: "Antiajedrez",
    startFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1",
  },
  horde: {
    name: "horde",
    title: "Horde",
    titleEs: "Horda",
    startFen: "rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1",
  },
  racingKings: {
    name: "racingKings",
    title: "Racing Kings",
    titleEs: "Carrera de reyes",
    startFen: "8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1",
  },
};

export const VARIANT_NAMES = Object.keys(VARIANTS) as VariantName[];

const KNIGHT_TABLE: ReadonlyArray<[number, number]> = [
  [0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4],
];

/** Chess960 starting position by Scharnagl number (0–959). 518 is the standard setup. */
export function chess960Fen(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 959) throw new RangeError("Chess960 number must be 0–959");
  const rank: (string | null)[] = new Array(8).fill(null);
  rank[(n % 4) * 2 + 1] = "B";
  n = Math.floor(n / 4);
  rank[(n % 4) * 2] = "B";
  n = Math.floor(n / 4);
  const place = (piece: string, index: number) => {
    let seen = -1;
    for (let f = 0; f < 8; f++) {
      if (rank[f] === null && ++seen === index) {
        rank[f] = piece;
        return;
      }
    }
  };
  place("Q", n % 6);
  n = Math.floor(n / 6);
  const [k1, k2] = KNIGHT_TABLE[n];
  place("N", k2); // place the later one first so the earlier index stays valid
  place("N", k1);
  place("R", 0);
  place("K", 0);
  place("R", 0);
  const white = rank.join("");
  return `${white.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${white} w KQkq - 0 1`;
}

export function randomChess960Fen(random: () => number = Math.random): { id: number; fen: string } {
  const id = Math.floor(random() * 960);
  return { id, fen: chess960Fen(id) };
}

/** Map a PGN `Variant` tag to a variant name. */
export function variantFromPgnTag(tag: string | undefined): VariantName {
  const t = (tag ?? "").toLowerCase().replace(/[\s_-]/g, "");
  if (t.includes("960") || t.includes("fischer")) return "chess960";
  if (t === "kingofthehill" || t === "koth") return "kingOfTheHill";
  if (t === "threecheck" || t === "3check") return "threeCheck";
  if (t === "antichess" || t === "giveaway" || t === "suicide") return "antichess";
  if (t === "horde") return "horde";
  if (t === "racingkings") return "racingKings";
  return "standard";
}
