import "./css/base.css";
import "./css/pieces.css";

// Board
export { Chessboard } from "./board/Chessboard";
export type { BoardMove, ChessboardProps, PieceRenderInfo } from "./board/Chessboard";
export { SHAPE_COLORS } from "./board/colors";

// Analysis
export { AnalysisBoard } from "./analysis/AnalysisBoard";
export type { AnalysisBoardProps } from "./analysis/AnalysisBoard";
export { MoveList } from "./analysis/MoveList";
export type { MoveListProps } from "./analysis/MoveList";
export { useAnalysis } from "./analysis/useAnalysis";
export type { Analysis, MoveInput, UseAnalysisOptions } from "./analysis/useAnalysis";
export { GameTree, PgnError } from "./analysis/tree";
export type { MoveInfo, TreeNode } from "./analysis/tree";

// Rules engine (zero dependencies)
export { FenError, Position, parsePlacement, parseSquare, squareName } from "./chess/position";
export { makeSan, makeUci, parseSan } from "./chess/san";
export {
  STANDARD_FEN,
  VARIANTS,
  VARIANT_NAMES,
  chess960Fen,
  randomChess960Fen,
  variantFromPgnTag,
} from "./chess/variants";
export type { VariantInfo } from "./chess/variants";
export type { Move, Outcome, OutcomeReason, Role, Side, VariantName } from "./chess/types";

// Voice and spoken descriptions
export { useVoiceControl } from "./voice/useVoiceControl";
export type { LocalAvailability, UseVoiceControlOptions, VoiceControl } from "./voice/useVoiceControl";
export { normalizeTranscript, parseVoiceCommand } from "./voice/parse";
export type { VoiceCommand } from "./voice/parse";
export { describeMove, describePosition, describeSquare } from "./voice/describe";
export { describePiece, outcomeText, pieceName, variantTitle } from "./i18n";

export type { ChessboardTheme, Locale, Orientation, Shape, ShapeColor } from "./types";
