import { Position, roleOf, sideOf, squareName } from "../chess/position";
import type { Role, Side, VariantName } from "../chess/types";
import { describePiece, outcomeText, pieceName, sideName } from "../i18n";
import type { Locale } from "../types";

const SAN_PARTS = /^([NBRQK])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([NBRQK]))?([+#])?$/;

/** Spoken form of a SAN move: "Nxf3+" → "Caballo toma f3, jaque" / "Knight takes f3, check". */
export function describeMove(san: string, locale: Locale): string {
  const es = locale === "es";
  const suffix = san.endsWith("#") ? (es ? ", jaque mate" : ", checkmate") : san.endsWith("+") ? (es ? ", jaque" : ", check") : "";
  const clean = san.replace(/[+#?!]+$/, "");
  if (clean === "O-O") return (es ? "Enroque corto" : "Castles kingside") + suffix;
  if (clean === "O-O-O") return (es ? "Enroque largo" : "Castles queenside") + suffix;
  const m = clean.match(SAN_PARTS);
  if (!m) return san;
  const [, piece, from, capture, to, promotion] = m;
  const words: string[] = [];
  if (piece) words.push(capitalize(pieceName(piece.toLowerCase() as Role, locale)));
  if (from) words.push(from);
  if (capture) words.push(es ? "toma" : "takes");
  words.push(to);
  if (promotion) words.push(es ? "corona" : "promotes to", pieceName(promotion.toLowerCase() as Role, locale));
  return capitalize(words.join(" ")) + suffix;
}

/** Full spoken description of a position, grouped by side and piece type. */
export function describePosition(fen: string, variant: VariantName, locale: Locale): string {
  const es = locale === "es";
  let pos: Position;
  try {
    pos = Position.fromFen(fen, variant);
  } catch {
    return es ? "Posición no válida." : "Invalid position.";
  }
  const order: Role[] = ["k", "q", "r", "b", "n", "p"];
  const sentences: string[] = [];
  for (const side of ["w", "b"] as Side[]) {
    const groups: string[] = [];
    for (const role of order) {
      const squares: string[] = [];
      pos.board.forEach((p, sq) => {
        if (p && sideOf(p) === side && roleOf(p) === role) squares.push(squareName(sq));
      });
      if (!squares.length) continue;
      const name = pieceName(role, locale, squares.length > 1);
      groups.push(`${name} ${es ? "en" : "on"} ${joinList(squares, locale)}`);
    }
    const label = capitalize(sideName(side, locale));
    sentences.push(groups.length ? `${label}: ${groups.join("; ")}.` : `${label}: ${es ? "sin piezas" : "no pieces"}.`);
  }
  const outcome = pos.outcome();
  if (outcome) {
    sentences.push(outcomeText(outcome, locale));
  } else {
    const side = sideName(pos.turn, locale);
    sentences.push(es ? `Juegan las ${side}.` : `${side} to move.`);
    if (pos.isCheck()) sentences.push(es ? "Están en jaque." : "They are in check.");
  }
  if (pos.remainingChecks) {
    const { w, b } = pos.remainingChecks;
    sentences.push(es ? `Jaques restantes: blancas ${w}, negras ${b}.` : `Checks left: White ${w}, Black ${b}.`);
  }
  return sentences.join(" ");
}

/** "e4: caballo blanco" / "e4: empty". */
export function describeSquare(fen: string, square: string, locale: Locale): string {
  const pos = (() => {
    try {
      return Position.fromFen(fen);
    } catch {
      return null;
    }
  })();
  const index = square.charCodeAt(0) - 97 + 8 * (Number(square[1]) - 1);
  const piece = pos?.pieceAt(index);
  if (!piece) return `${square}: ${locale === "es" ? "vacía" : "empty"}`;
  return `${square}: ${describePiece(sideOf(piece), roleOf(piece), locale)}`;
}

function joinList(items: string[], locale: Locale): string {
  if (items.length <= 1) return items.join("");
  const and = locale === "es" ? "y" : "and";
  return `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
