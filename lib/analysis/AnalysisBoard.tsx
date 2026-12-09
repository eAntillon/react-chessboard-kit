import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Chessboard, type ChessboardProps } from "../board/Chessboard";
import type { VariantName } from "../chess/types";
import { STRINGS, outcomeText, sideName, variantTitle } from "../i18n";
import type { Orientation } from "../types";
import { describeMove } from "../voice/describe";
import type { VoiceCommand } from "../voice/parse";
import { type UseVoiceControlOptions, useVoiceControl } from "../voice/useVoiceControl";
import { MoveList } from "./MoveList";
import { type Analysis, useAnalysis } from "./useAnalysis";

export interface AnalysisBoardProps
  extends Omit<
    ChessboardProps,
    "position" | "boardPosition" | "onMove" | "shapes" | "onShapesChange" | "lastMove" | "variant" | "orientation"
  > {
  /** Control the analysis from outside with `useAnalysis()`. Otherwise it is created internally. */
  analysis?: Analysis;
  initialFen?: string;
  initialPgn?: string;
  variant?: VariantName;
  /** Initial orientation (the flip button toggles it). */
  orientation?: Orientation;
  /** Show the voice-control button. Pass options to customize it. */
  voice?: boolean | Pick<UseVoiceControlOptions, "lang" | "requireLocal" | "speakFeedback">;
  /** Show the comment editor for the current move. Default `true`. */
  showComments?: boolean;
}

function isTextField(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/**
 * Full analysis board: board with arrows and variations, move list, navigation,
 * comments, game status for every variant and optional local voice control.
 */
export function AnalysisBoard(props: AnalysisBoardProps) {
  const { analysis: external, initialFen, initialPgn, variant, ...rest } = props;
  const internal = useAnalysis({ fen: initialFen, pgn: initialPgn, variant });
  return <AnalysisBoardView {...rest} analysis={external ?? internal} />;
}

function AnalysisBoardView({
  analysis,
  orientation: initialOrientation = "white",
  voice,
  showComments = true,
  locale = "en",
  className,
  ...boardProps
}: Omit<AnalysisBoardProps, "analysis" | "initialFen" | "initialPgn" | "variant"> & { analysis: Analysis }) {
  const strings = STRINGS[locale];
  const [orientation, setOrientation] = useState<Orientation>(initialOrientation);
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));

  const voiceOptions = typeof voice === "object" ? voice : {};
  const onVoiceCommand = (command: VoiceCommand) => {
    switch (command.type) {
      case "move":
        analysis.play(command.move);
        break;
      case "previous":
        analysis.back();
        break;
      case "next":
        analysis.forward();
        break;
      case "first":
        analysis.first();
        break;
      case "last":
        analysis.last();
        break;
      case "flip":
        flip();
        break;
    }
  };
  const voiceControl = useVoiceControl({
    fen: analysis.fen,
    variant: analysis.variant,
    locale,
    onCommand: onVoiceCommand,
    ...voiceOptions,
  });

  // While voice control is on, read out every move we land on (played, navigated, by mouse or by voice).
  const currentId = analysis.current.id;
  const currentSan = analysis.current.move?.san;
  const gameOutcome = analysis.outcome;
  const { listening, speak } = voiceControl;
  const localOnly = voiceOptions.requireLocal !== false;
  const downloadingModel = localOnly && voiceControl.localRecognition === "downloading";
  const spokenNode = useRef(currentId);
  useEffect(() => {
    if (spokenNode.current === currentId) return;
    spokenNode.current = currentId;
    if (!listening) return;
    const text = currentSan
      ? describeMove(currentSan, locale)
      : locale === "es"
        ? "Posición inicial."
        : "Starting position.";
    speak(text + (gameOutcome ? ` ${outcomeText(gameOutcome, locale)}` : ""));
  }, [currentId, currentSan, gameOutcome, listening, speak, locale]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (isTextField(e.target) || (e.target as Element).closest?.(".rck-grid, .rck-promotion")) return;
    const actions: Record<string, () => void> = {
      ArrowLeft: analysis.back,
      ArrowRight: analysis.forward,
      ArrowUp: analysis.first,
      ArrowDown: analysis.last,
      Home: analysis.first,
      End: analysis.last,
      f: flip,
    };
    const action = actions[e.key];
    if (action && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      action();
    }
  };

  const { position, outcome, current } = analysis;
  let status: string;
  if (outcome) status = outcomeText(outcome, locale);
  else {
    status = strings.toMove(sideName(position.turn, locale));
    if (position.isCheck()) status += locale === "es" ? " Jaque." : " Check.";
  }
  const isVariation = current !== analysis.tree.root && !analysis.tree.isMainline(current.id);
  let voiceMessage = voiceControl.error;
  if (downloadingModel) voiceMessage = strings.downloadingModel(voiceControl.lang);
  else if (!voiceMessage && listening) {
    voiceMessage = voiceControl.transcript ? `“${voiceControl.transcript}”` : strings.voiceListening;
  } else if (!voiceMessage && !voiceControl.supported.recognition) {
    voiceMessage = strings.voiceUnavailable;
  } else if (!voiceMessage && localOnly && voiceControl.localRecognition === "unavailable") {
    voiceMessage = strings.localVoiceUnavailable;
  }

  return (
    <div className={`rck-analysis-shell${className ? ` ${className}` : ""}`}>
      <div className="rck-analysis rck-analysis--wide" onKeyDown={onKeyDown}>
        <Chessboard
          {...boardProps}
          locale={locale}
          position={analysis.fen}
          variant={analysis.variant}
          orientation={orientation}
          lastMove={analysis.lastMove}
          shapes={current.shapes ?? []}
          onShapesChange={(shapes) => analysis.setShapes(shapes)}
          onMove={(move) => analysis.play(move)}
        />
        <div className="rck-analysis-side">
          <div
            className={`rck-status${outcome ? " rck-status--over" : ""}`}
            data-turn={outcome ? undefined : position.turn}
            role="status"
          >
            {analysis.variant !== "standard" && <span>{variantTitle(analysis.variant, locale)} · </span>}
            {status}
            {position.remainingChecks && (
              <span className="rck-status-detail">{strings.remainingChecks(position.remainingChecks.w, position.remainingChecks.b)}</span>
            )}
          </div>
          {voice && (
            <div className="rck-voice">
              <div className="rck-voice-head">
                <div className="rck-voice-label">
                  <span className="rck-mic-icon" aria-hidden="true" />
                  {localOnly ? strings.localVoice : strings.voiceControl}
                </div>
                <button
                  type="button"
                  className="rck-btn rck-voice-toggle"
                  data-listening={listening}
                  onClick={voiceControl.toggle}
                  disabled={!voiceControl.supported.recognition || downloadingModel}
                >
                  {downloadingModel ? strings.voicePreparing : listening ? strings.voiceOn : strings.voiceOff}
                </button>
              </div>
              <div className="rck-voice-feedback" data-error={!!voiceControl.error} role="status">
                {voiceMessage}
              </div>
              {!voiceMessage && (
                <p className="rck-voice-example">
                  {strings.voiceExample} <q>{strings.voicePhrase}</q> <span aria-hidden="true">→</span> <code>Nf3</code>
                </p>
              )}
            </div>
          )}
          <div className="rck-moves-title">{strings.moves}</div>
          <MoveList
            tree={analysis.tree}
            currentId={current.id}
            onSelect={analysis.goTo}
            locale={locale}
            version={analysis.version}
          />
          <div className="rck-controls rck-controls--nav" role="group" aria-label={strings.moveNavigation}>
            <button type="button" className="rck-btn" onClick={analysis.first} disabled={!analysis.canGoBack} aria-label={strings.first} title={strings.first}>
              <span className="rck-nav-icon rck-nav-icon--back rck-nav-icon--edge" aria-hidden="true" />
            </button>
            <button type="button" className="rck-btn" onClick={analysis.back} disabled={!analysis.canGoBack} aria-label={strings.previous} title={strings.previous}>
              <span className="rck-nav-icon rck-nav-icon--back" aria-hidden="true" />
            </button>
            <button type="button" className="rck-btn" onClick={analysis.forward} disabled={!analysis.canGoForward} aria-label={strings.next} title={strings.next}>
              <span className="rck-nav-icon" aria-hidden="true" />
            </button>
            <button type="button" className="rck-btn" onClick={analysis.last} disabled={!analysis.canGoForward} aria-label={strings.last} title={strings.last}>
              <span className="rck-nav-icon rck-nav-icon--edge" aria-hidden="true" />
            </button>
            <button type="button" className="rck-btn" onClick={flip} aria-label={strings.flip} title={strings.flip}>
              <span className="rck-flip-icon" aria-hidden="true" />
            </button>
          </div>
          {current !== analysis.tree.root && (
            <div className="rck-controls">
              {isVariation && (
                <button type="button" className="rck-btn" onClick={() => analysis.promote()}>
                  {strings.promoteLine}
                </button>
              )}
              <button type="button" className="rck-btn" onClick={() => analysis.deleteNode()}>
                {strings.deleteLine}
              </button>
            </div>
          )}
          {showComments && current !== analysis.tree.root && (
            <textarea
              key={current.id}
              className="rck-comment-input"
              rows={2}
              aria-label={locale === "es" ? "Comentario de la jugada" : "Move comment"}
              placeholder={locale === "es" ? "Comentario…" : "Comment…"}
              defaultValue={current.comment ?? ""}
              onBlur={(e) => {
                if ((current.comment ?? "") !== e.target.value.trim()) analysis.setComment(e.target.value);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
