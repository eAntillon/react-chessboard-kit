import { Position, roleOf, squareFile, squareRank } from "../chess/position";
import { makeSan } from "../chess/san";
import type { Move, Role, VariantName } from "../chess/types";
import type { Locale } from "../types";

export type VoiceCommand =
  | { type: "move"; move: Move; san: string; heard: string }
  | { type: "ambiguous"; options: string[]; heard: string }
  | { type: "illegal"; heard: string }
  | { type: "previous" }
  | { type: "next" }
  | { type: "first" }
  | { type: "last" }
  | { type: "flip" }
  | { type: "describe" }
  | { type: "square"; square: string }
  | { type: "legalMoves" }
  | { type: "repeat" }
  | { type: "help" }
  | { type: "stop" }
  | { type: "unknown"; heard: string };

type Weight = "strong" | "weak";

const FILE_WORDS: Record<string, [string, Weight]> = {
  a: ["a", "weak"], alfa: ["a", "strong"], alpha: ["a", "strong"], ay: ["a", "weak"],
  b: ["b", "strong"], be: ["b", "strong"], bee: ["b", "strong"], ve: ["b", "weak"], uve: ["b", "weak"], bravo: ["b", "strong"],
  c: ["c", "strong"], ce: ["c", "strong"], se: ["c", "weak"], see: ["c", "weak"], sea: ["c", "weak"], cee: ["c", "strong"], charlie: ["c", "strong"],
  d: ["d", "strong"], de: ["d", "weak"], dee: ["d", "strong"], delta: ["d", "strong"],
  e: ["e", "weak"], echo: ["e", "strong"], eco: ["e", "strong"],
  f: ["f", "strong"], efe: ["f", "strong"], ef: ["f", "strong"], eff: ["f", "strong"], foxtrot: ["f", "strong"],
  g: ["g", "strong"], ge: ["g", "strong"], je: ["g", "weak"], gee: ["g", "strong"], golf: ["g", "strong"],
  h: ["h", "strong"], hache: ["h", "strong"], ache: ["h", "strong"], aitch: ["h", "strong"], age: ["h", "weak"], hotel: ["h", "strong"],
};

const RANK_WORDS: Record<string, [number, Weight]> = {
  uno: [1, "strong"], un: [1, "weak"], una: [1, "weak"], one: [1, "strong"], won: [1, "weak"],
  dos: [2, "strong"], two: [2, "strong"], to: [2, "weak"], too: [2, "weak"],
  tres: [3, "strong"], three: [3, "strong"], tree: [3, "weak"],
  cuatro: [4, "strong"], four: [4, "strong"], for: [4, "weak"], fore: [4, "weak"],
  cinco: [5, "strong"], five: [5, "strong"],
  seis: [6, "strong"], six: [6, "strong"],
  siete: [7, "strong"], seven: [7, "strong"],
  ocho: [8, "strong"], eight: [8, "strong"], ate: [8, "weak"],
};

const PIECE_WORDS: Record<string, Role> = {
  peon: "p", peones: "p", pawn: "p", pawns: "p",
  caballo: "n", knight: "n", night: "n", nite: "n", horse: "n",
  alfil: "b", bishop: "b",
  torre: "r", rook: "r", rock: "r", rok: "r",
  dama: "q", reina: "q", queen: "q",
  rey: "k", king: "k",
};

const CAPTURE_WORDS = new Set(["toma", "tomo", "come", "captura", "capturo", "por", "x", "equis", "takes", "take", "captures", "capture", "ex", "times"]);
const PROMOTE_WORDS = new Set(["corona", "coronar", "corono", "promociona", "promocionar", "promueve", "promote", "promotes", "promoting", "equals"]);
const CASTLE_WORDS = new Set(["enroque", "enroca", "enroco", "enrocar", "castle", "castles", "castling"]);
const KINGSIDE_WORDS = new Set(["corto", "kingside", "short"]);
const QUEENSIDE_WORDS = new Set(["largo", "queenside", "long"]);

/** Commands, matched as whole phrases in the normalized transcript. */
const COMMANDS: Array<[VoiceCommand["type"], string[]]> = [
  ["stop", ["deja de escuchar", "detente", "detener", "desactivar voz", "apagar voz", "para de escuchar", "stop listening", "stop", "parar"]],
  ["help", ["ayuda", "comandos", "help", "commands"]],
  ["repeat", ["repite", "repetir", "otra vez", "repeat", "say again", "again"]],
  ["legalMoves", ["movimientos posibles", "movimientos legales", "que puedo jugar", "jugadas posibles", "opciones", "legal moves", "possible moves", "options"]],
  ["describe", ["describe", "describir", "posicion", "donde estan", "lee el tablero", "leer tablero", "position", "read the board", "read board", "where are"]],
  ["flip", ["girar", "gira", "voltear", "voltea", "rotar", "rota", "invertir", "flip", "rotate", "turn the board", "turn board"]],
  ["first", ["al inicio", "al principio", "inicio", "principio", "go to start", "beginning", "start", "first"]],
  ["last", ["al final", "final", "ultima", "go to end", "end", "last"]],
  ["previous", ["atras", "anterior", "deshacer", "deshaz", "regresa", "retrocede", "back", "previous", "undo", "go back", "take back"]],
  ["next", ["siguiente", "adelante", "avanza", "next", "forward"]],
];

const QUESTION_WORDS = ["que hay en", "que hay", "casilla", "what is on", "whats on", "what s on", "what on", "square"];

export function normalizeTranscript(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // strip accents left as combining marks by NFD
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Token =
  | { kind: "square"; value: number }
  | { kind: "file"; value: number; weight: Weight }
  | { kind: "rank"; value: number; weight: Weight }
  | { kind: "piece"; value: Role }
  | { kind: "capture" }
  | { kind: "promote" }
  | { kind: "castle" }
  | { kind: "kingside" }
  | { kind: "queenside" }
  | { kind: "word"; value: string };

function lex(normalized: string): Token[] {
  const raw: Token[] = [];
  for (const word of normalized.split(" ")) {
    if (!word) continue;
    // "e4", "e2e4", "cxd5", "exd5"
    const squares = word.match(/^([a-h][1-8])+$/) ? word.match(/[a-h][1-8]/g) : null;
    if (squares) {
      for (const s of squares) raw.push({ kind: "square", value: s.charCodeAt(0) - 97 + 8 * (Number(s[1]) - 1) });
      continue;
    }
    const capture = word.match(/^([a-h])x([a-h][1-8])$/);
    if (capture) {
      raw.push({ kind: "file", value: capture[1].charCodeAt(0) - 97, weight: "strong" });
      raw.push({ kind: "capture" });
      raw.push({ kind: "square", value: capture[2].charCodeAt(0) - 97 + 8 * (Number(capture[2][1]) - 1) });
      continue;
    }
    if (/^[1-8]$/.test(word)) {
      raw.push({ kind: "rank", value: Number(word), weight: "strong" });
      continue;
    }
    if (word in PIECE_WORDS) raw.push({ kind: "piece", value: PIECE_WORDS[word] });
    else if (CAPTURE_WORDS.has(word)) raw.push({ kind: "capture" });
    else if (PROMOTE_WORDS.has(word)) raw.push({ kind: "promote" });
    else if (CASTLE_WORDS.has(word)) raw.push({ kind: "castle" });
    else if (KINGSIDE_WORDS.has(word)) raw.push({ kind: "kingside" });
    else if (QUEENSIDE_WORDS.has(word)) raw.push({ kind: "queenside" });
    else if (word in FILE_WORDS) {
      const [f, weight] = FILE_WORDS[word];
      raw.push({ kind: "file", value: f.charCodeAt(0) - 97, weight });
    } else if (word in RANK_WORDS) {
      const [r, weight] = RANK_WORDS[word];
      raw.push({ kind: "rank", value: r, weight });
    } else raw.push({ kind: "word", value: word });
  }
  // Merge "file rank" pairs into squares ("efe tres" → f3, "e 4" → e4).
  const out: Token[] = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i];
    const next = raw[i + 1];
    const afterNext = raw[i + 2];
    const weakRankIsPreposition =
      next?.kind === "rank" && next.weight === "weak" && (afterNext?.kind === "square" || afterNext?.kind === "file");
    if (t.kind === "file" && next?.kind === "rank" && !weakRankIsPreposition) {
      out.push({ kind: "square", value: t.value + 8 * (next.value - 1) });
      i++;
    } else {
      out.push(t);
    }
  }
  return out;
}

/**
 * Turn a speech transcript into a board command, matching moves against the legal moves of `fen`.
 * Understands Spanish and English (piece names, spoken letters/numbers, NATO alphabet) regardless of `locale`.
 */
export function parseVoiceCommand(
  transcript: string,
  fen: string,
  variant: VariantName = "standard",
  // Reserved for future locale-specific rules; both languages are always understood.
  _locale: Locale = "en",
): VoiceCommand {
  void _locale;
  const heard = transcript.trim();
  const text = normalizeTranscript(transcript);
  if (!text) return { type: "unknown", heard };
  const tokens = lex(text);
  const squares = tokens.filter((t): t is Extract<Token, { kind: "square" }> => t.kind === "square").map((t) => t.value);
  const pieces = tokens.filter((t): t is Extract<Token, { kind: "piece" }> => t.kind === "piece");
  const hasCastle = tokens.some((t) => t.kind === "castle") || /\b(o|0) (o|0)\b/.test(text);

  // "¿Qué hay en e4?" / "What's on e4?"
  if (squares.length === 1 && !pieces.length && QUESTION_WORDS.some((q) => text.startsWith(q))) {
    const sq = squares[0];
    return { type: "square", square: String.fromCharCode(97 + squareFile(sq)) + (squareRank(sq) + 1) };
  }

  if (squares.length || hasCastle) {
    let pos: Position;
    try {
      pos = Position.fromFen(fen, variant);
    } catch {
      return { type: "illegal", heard };
    }
    return matchMove(pos, tokens, squares, text, heard);
  }

  for (const [type, phrases] of COMMANDS) {
    if (phrases.some((p) => new RegExp(`(^| )${p}( |$)`).test(text))) return { type } as VoiceCommand;
  }
  return { type: "unknown", heard };
}

function matchMove(pos: Position, tokens: Token[], squares: number[], text: string, heard: string): VoiceCommand {
  const legal = pos.legalMoves();
  let candidates: Move[];

  const castleWord = tokens.some((t) => t.kind === "castle");
  if (castleWord || (!squares.length && /\b(o|0) (o|0)\b/.test(text))) {
    let side: "k" | "q" | null = null;
    if (tokens.some((t) => t.kind === "kingside") || (!castleWord && !/\b(o|0) (o|0) (o|0)\b/.test(text))) side = "k";
    if (tokens.some((t) => t.kind === "queenside") || /\b(o|0) (o|0) (o|0)\b/.test(text)) side = "q";
    if (castleWord && side === null) {
      // "castle king side" / "enroque del lado de la dama"
      const pieceAfter = tokens.find((t) => t.kind === "piece") as Extract<Token, { kind: "piece" }> | undefined;
      if (pieceAfter?.value === "k") side = "k";
      if (pieceAfter?.value === "q") side = "q";
    }
    candidates = legal.filter(
      (m) => pos.isCastling(m) && (side === null || (squareFile(m.to) > squareFile(m.from)) === (side === "k")),
    );
    return resolve(pos, candidates, heard);
  }

  const targetIndex = tokens.findIndex((t) => t.kind === "square" && t.value === squares[squares.length - 1]);
  const before = tokens.slice(0, targetIndex);
  const after = tokens.slice(targetIndex + 1);
  const from = squares.length >= 2 ? squares[squares.length - 2] : undefined;
  const to = squares[squares.length - 1];

  const pieceBefore = before.find((t) => t.kind === "piece") as Extract<Token, { kind: "piece" }> | undefined;
  const pieceAfter = after.find((t) => t.kind === "piece") as Extract<Token, { kind: "piece" }> | undefined;
  const promoteWord = tokens.some((t) => t.kind === "promote");
  const promotion = pieceAfter?.value ?? (promoteWord ? pieceBefore?.value : undefined);
  const role = promoteWord && !pieceAfter ? undefined : pieceBefore?.value;
  const capture = tokens.some((t) => t.kind === "capture");

  // Lone file / rank between the piece and the target: disambiguation ("caballo b d7").
  const hintFile = before.find((t) => t.kind === "file" && t.weight === "strong") as Extract<Token, { kind: "file" }> | undefined;
  const hintRank = before.find((t) => t.kind === "rank" && t.weight === "strong") as Extract<Token, { kind: "rank" }> | undefined;

  candidates = legal.filter((m) => {
    const target = pos.isCastling(m) ? pos.castlingTarget(m).king : m.to;
    if (target !== to && m.to !== to) return false;
    if (from !== undefined && m.from !== from) return false;
    const r = roleOf(pos.pieceAt(m.from)!);
    if (role && r !== role) return false;
    if (hintFile && squareFile(m.from) !== hintFile.value) return false;
    if (hintRank && squareRank(m.from) !== hintRank.value - 1) return false;
    if (promotion && m.promotion && m.promotion !== promotion) return false;
    return true;
  });

  if (capture) {
    const captures = candidates.filter((m) => pos.isCapture(m));
    if (captures.length) candidates = captures;
  }
  // No piece named and only a target square: a pawn move is what SAN means.
  if (!role && from === undefined) {
    const pawnMoves = candidates.filter((m) => roleOf(pos.pieceAt(m.from)!) === "p");
    if (pawnMoves.length) candidates = pawnMoves;
  }
  // Promotion not specified: default to queen.
  if (candidates.length > 1 && candidates.every((m) => m.promotion && m.from === candidates[0].from && m.to === candidates[0].to)) {
    candidates = candidates.filter((m) => m.promotion === (promotion ?? "q"));
  }
  return resolve(pos, candidates, heard);
}

function resolve(pos: Position, candidates: Move[], heard: string): VoiceCommand {
  if (candidates.length === 1) return { type: "move", move: candidates[0], san: makeSan(pos, candidates[0]), heard };
  if (candidates.length > 1) {
    const options = [...new Set(candidates.map((m) => makeSan(pos, m)))];
    return { type: "ambiguous", options, heard };
  }
  return { type: "illegal", heard };
}
