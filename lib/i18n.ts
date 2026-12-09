import type { Outcome, Role, Side, VariantName } from "./chess/types";
import type { Locale } from "./types";
import { VARIANTS } from "./chess/variants";

const PIECES: Record<Locale, Record<Role, [singular: string, plural: string]>> = {
  en: {
    p: ["pawn", "pawns"],
    n: ["knight", "knights"],
    b: ["bishop", "bishops"],
    r: ["rook", "rooks"],
    q: ["queen", "queens"],
    k: ["king", "kings"],
  },
  es: {
    p: ["peón", "peones"],
    n: ["caballo", "caballos"],
    b: ["alfil", "alfiles"],
    r: ["torre", "torres"],
    q: ["dama", "damas"],
    k: ["rey", "reyes"],
  },
};

const FEMININE_ES = new Set<Role>(["r", "q"]);

export function pieceName(role: Role, locale: Locale, plural = false): string {
  return PIECES[locale][role][plural ? 1 : 0];
}

/** "white knight" / "caballo blanco" / "dama negra". */
export function describePiece(side: Side, role: Role, locale: Locale): string {
  if (locale === "es") {
    const fem = FEMININE_ES.has(role);
    const color = side === "w" ? (fem ? "blanca" : "blanco") : fem ? "negra" : "negro";
    return `${pieceName(role, locale)} ${color}`;
  }
  return `${side === "w" ? "white" : "black"} ${pieceName(role, locale)}`;
}

export function sideName(side: Side, locale: Locale): string {
  if (locale === "es") return side === "w" ? "blancas" : "negras";
  return side === "w" ? "White" : "Black";
}

export function variantTitle(variant: VariantName, locale: Locale): string {
  return locale === "es" ? VARIANTS[variant].titleEs : VARIANTS[variant].title;
}

export const STRINGS = {
  en: {
    board: "Chess board",
    instructions:
      "Arrow keys move between squares. Enter or Space picks up a piece and drops it on a highlighted square. Escape cancels.",
    empty: "empty",
    legalTarget: "legal move",
    legalCapture: "legal capture",
    selected: "selected",
    check: "in check",
    promoteTo: "Promote to",
    cancel: "Cancel",
    noMoves: "no legal moves",
    selectedAnnouncement: (piece: string, square: string, count: number) =>
      `${piece} on ${square} selected, ${count} legal ${count === 1 ? "move" : "moves"}.`,
    deselected: "Selection cleared.",
    illegal: "Illegal move.",
    toMove: (side: string) => `${side} to move.`,
    first: "Start",
    previous: "Previous move",
    next: "Next move",
    last: "End",
    flip: "Flip board",
    deleteLine: "Delete from here",
    promoteLine: "Promote variation",
    moves: "Moves",
    moveNavigation: "Move navigation",
    noMovesYet: "No moves yet. Play on the board or load a PGN.",
    voiceControl: "Voice control",
    localVoice: "On-device voice",
    voiceOn: "Stop listening",
    voiceOff: "Enable voice",
    voicePreparing: "Preparing…",
    voiceExample: "Example",
    voicePhrase: "knight f three",
    voiceListening: "Listening…",
    voiceUnavailable: "This browser does not support speech recognition.",
    localVoiceUnavailable: "On-device voice recognition is unavailable for this language.",
    downloadingModel: (lang: string) =>
      `Downloading the on-device speech model (${lang}). The microphone will start when it’s ready.`,
    remainingChecks: (w: number, b: number) => `Checks left — White: ${w}, Black: ${b}`,
  },
  es: {
    board: "Tablero de ajedrez",
    instructions:
      "Las flechas mueven entre casillas. Enter o Espacio toma una pieza y la suelta en una casilla resaltada. Escape cancela.",
    empty: "vacía",
    legalTarget: "movimiento posible",
    legalCapture: "captura legal",
    selected: "seleccionada",
    check: "en jaque",
    promoteTo: "Coronar en",
    cancel: "Cancelar",
    noMoves: "sin movimientos legales",
    selectedAnnouncement: (piece: string, square: string, count: number) =>
      `Seleccionado: ${piece} en ${square}, ${count} ${count === 1 ? "movimiento posible" : "movimientos posibles"}.`,
    deselected: "Selección cancelada.",
    illegal: "Movimiento ilegal.",
    toMove: (side: string) => `Juegan las ${side}.`,
    first: "Inicio",
    previous: "Jugada anterior",
    next: "Jugada siguiente",
    last: "Final",
    flip: "Girar tablero",
    deleteLine: "Borrar desde aquí",
    promoteLine: "Subir variante",
    moves: "Jugadas",
    moveNavigation: "Navegación de jugadas",
    noMovesYet: "Aún no hay jugadas. Juega en el tablero o carga un PGN.",
    voiceControl: "Control por voz",
    localVoice: "Voz local",
    voiceOn: "Dejar de escuchar",
    voiceOff: "Activar voz",
    voicePreparing: "Preparando…",
    voiceExample: "Ejemplo",
    voicePhrase: "caballo efe tres",
    voiceListening: "Escuchando…",
    voiceUnavailable: "Este navegador no admite el reconocimiento de voz.",
    localVoiceUnavailable: "El reconocimiento de voz local no está disponible para este idioma.",
    downloadingModel: (lang: string) =>
      `Descargando el modelo de voz local (${lang}). El micrófono se activará cuando esté listo.`,
    remainingChecks: (w: number, b: number) => `Jaques restantes — Blancas: ${w}, Negras: ${b}`,
  },
} as const;

export type Strings = (typeof STRINGS)[Locale];

export function outcomeText(outcome: Outcome, locale: Locale): string {
  const winner = outcome.winner ? sideName(outcome.winner, locale) : null;
  if (locale === "es") {
    const win = winner ? `Ganan las ${winner}` : "Tablas";
    switch (outcome.reason) {
      case "checkmate": return `Jaque mate. ${win}.`;
      case "stalemate": return outcome.winner ? `Sin movimientos. ${win}.` : "Rey ahogado. Tablas.";
      case "insufficientMaterial": return "Material insuficiente. Tablas.";
      case "kingOfTheHill": return `Rey en el centro. ${win}.`;
      case "threeChecks": return `Tercer jaque. ${win}.`;
      case "raceFinished": return winner ? `Rey en la octava fila. ${win}.` : "Ambos reyes llegaron. Tablas.";
      case "noPieces": return `Se quedaron sin piezas. ${win}.`;
      case "hordeDestroyed": return `La horda fue destruida. ${win}.`;
    }
  }
  const win = winner ? `${winner} wins` : "Draw";
  switch (outcome.reason) {
    case "checkmate": return `Checkmate. ${win}.`;
    case "stalemate": return outcome.winner ? `No moves left. ${win}.` : "Stalemate. Draw.";
    case "insufficientMaterial": return "Insufficient material. Draw.";
    case "kingOfTheHill": return `King reached the hill. ${win}.`;
    case "threeChecks": return `Third check. ${win}.`;
    case "raceFinished": return winner ? `King reached the 8th rank. ${win}.` : "Both kings arrived. Draw.";
    case "noPieces": return `Ran out of pieces. ${win}.`;
    case "hordeDestroyed": return `The horde was destroyed. ${win}.`;
  }
}
