import { useCallback, useEffect, useRef, useState } from "react";
import { Position } from "../chess/position";
import { makeSan } from "../chess/san";
import type { VariantName } from "../chess/types";
import type { Locale } from "../types";
import { describeMove, describePosition, describeSquare } from "./describe";
import { type VoiceCommand, parseVoiceCommand } from "./parse";

/* Minimal Web Speech API typings (not every TS DOM lib ships them). */
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  mode?: string;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionConstructor {
  new (): Recognition;
  available?(options: { langs: string[]; processLocally: boolean }): Promise<string>;
  install?(options: { langs: string[]; processLocally: boolean }): Promise<boolean>;
  availableOnDevice?(lang: string): Promise<string>;
  installOnDevice?(lang: string): Promise<boolean>;
}

export type LocalAvailability = "available" | "downloadable" | "downloading" | "unavailable" | "unknown";

export interface UseVoiceControlOptions {
  /** Current position; voice moves are matched against its legal moves. */
  fen: string;
  variant?: VariantName;
  /** Language of spoken feedback. Both Spanish and English commands are always understood. */
  locale?: Locale;
  /** BCP-47 tag for recognition and synthesis. Defaults to the browser language if it matches `locale`. */
  lang?: string;
  /**
   * Receives every recognized command. Apply `move`, `previous`, `next`, `first`, `last` and `flip`
   * in your app; informational commands are also answered by voice automatically.
   */
  onCommand?: (command: VoiceCommand) => void;
  /**
   * Only use on-device speech recognition and local synthesis voices. Default `true`:
   * if the browser cannot guarantee local processing, listening does not start.
   */
  requireLocal?: boolean;
  /** Speak feedback (ambiguous/illegal moves, descriptions, help). Default `true`. */
  speakFeedback?: boolean;
}

export interface VoiceControl {
  /** Speech recognition and synthesis exist in this browser. */
  supported: { recognition: boolean; synthesis: boolean };
  /** On-device recognition status for `lang`. */
  localRecognition: LocalAvailability;
  /** A local (on-device) synthesis voice exists for `lang`. */
  localVoice: boolean;
  listening: boolean;
  /** Last transcript (interim while speaking, final afterwards). */
  transcript: string;
  error: string | null;
  lang: string;
  start: () => Promise<void>;
  stop: () => void;
  toggle: () => void;
  /** Download the on-device model (must be called from a user gesture). */
  installLocalModel: () => Promise<boolean>;
  speak: (text: string) => void;
  cancelSpeech: () => void;
}

const HELP: Record<Locale, string> = {
  es: "Di un movimiento como: caballo efe tres, peón e cuatro, alfil toma c seis, enroque corto o e ocho corona dama. También: atrás, siguiente, inicio, final, girar, posición, qué hay en e cuatro, movimientos posibles, repite y deja de escuchar.",
  en: "Say a move like: knight f three, e four, bishop takes c six, castle kingside, or e eight promotes to queen. Also: back, next, start, end, flip, position, what's on e four, legal moves, repeat and stop listening.",
};

const ERRORS: Record<Locale, Record<string, string>> = {
  es: {
    unsupported: "Este navegador no tiene reconocimiento de voz.",
    "local-unavailable": "Este navegador no puede reconocer la voz en el dispositivo para este idioma, así que no se activó el micrófono (nada se envía a servidores).",
    "not-allowed": "Permiso de micrófono denegado.",
    "service-not-allowed": "El navegador no permite el reconocimiento de voz aquí.",
    "language-not-supported": "Idioma no disponible para reconocimiento de voz.",
    network: "El reconocimiento necesita red en este navegador.",
    "audio-capture": "No se encontró un micrófono.",
  },
  en: {
    unsupported: "This browser has no speech recognition.",
    "local-unavailable": "This browser cannot recognize speech on-device for this language, so the microphone was not started (nothing is sent to servers).",
    "not-allowed": "Microphone permission denied.",
    "service-not-allowed": "The browser does not allow speech recognition here.",
    "language-not-supported": "Language not available for speech recognition.",
    network: "Speech recognition needs the network in this browser.",
    "audio-capture": "No microphone found.",
  },
};

function getRecognition(): RecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

function defaultLang(locale: Locale): string {
  const nav = typeof navigator !== "undefined" ? navigator.language : "";
  if (nav.toLowerCase().startsWith(locale)) return nav;
  return locale === "es" ? "es-ES" : "en-US";
}

function normalizeAvailability(value: unknown): LocalAvailability {
  return value === "available" || value === "downloadable" || value === "downloading" || value === "unavailable"
    ? value
    : "unknown";
}

async function checkLocal(SR: RecognitionConstructor, lang: string): Promise<LocalAvailability> {
  try {
    if (typeof SR.available === "function") {
      return normalizeAvailability(await SR.available({ langs: [lang], processLocally: true }));
    }
    if (typeof SR.availableOnDevice === "function") return normalizeAvailability(await SR.availableOnDevice(lang));
  } catch {
    return "unavailable";
  }
  // The browser has no way to promise on-device processing.
  return "unavailable";
}

/** Ask the browser to download its on-device recognition model for `lang`. */
async function installModel(SR: RecognitionConstructor, lang: string): Promise<boolean> {
  try {
    if (typeof SR.install === "function") return await SR.install({ langs: [lang], processLocally: true });
    if (typeof SR.installOnDevice === "function") return await SR.installOnDevice(lang);
  } catch {
    /* reported through the availability check that follows */
  }
  return false;
}

function pickVoice(lang: string, requireLocal: boolean): SpeechSynthesisVoice | null | undefined {
  if (typeof window === "undefined" || !window.speechSynthesis) return undefined;
  const prefix = lang.split("-")[0].toLowerCase();
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const local = voices.filter((v) => v.localService);
  const exact = (list: SpeechSynthesisVoice[]) => list.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ?? list[0];
  if (local.length) return exact(local);
  return requireLocal ? null : exact(voices) ?? null;
}

/**
 * Voice control for a chessboard with the browser's Web Speech API.
 * By default it only runs when recognition happens on the device, and only speaks with local voices.
 */
export function useVoiceControl({
  fen,
  variant = "standard",
  locale = "en",
  lang: langOption,
  onCommand,
  requireLocal = true,
  speakFeedback = true,
}: UseVoiceControlOptions): VoiceControl {
  const lang = langOption ?? defaultLang(locale);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [localRecognition, setLocalRecognition] = useState<LocalAvailability>("unknown");
  const [localVoice, setLocalVoice] = useState(false);
  const [supported] = useState(() => ({
    recognition: !!getRecognition(),
    synthesis: typeof window !== "undefined" && !!window.speechSynthesis,
  }));

  const latest = useRef({ fen, variant, locale, onCommand, requireLocal, speakFeedback, lang });
  latest.current = { fen, variant, locale, onCommand, requireLocal, speakFeedback, lang };
  const recognition = useRef<Recognition | null>(null);
  const wantListening = useRef(false);
  const starting = useRef(false);
  const speakingUntil = useRef(0);
  const lastSpoken = useRef("");

  useEffect(() => {
    const SR = getRecognition();
    if (!SR) return;
    let cancelled = false;
    void checkLocal(SR, lang).then((status) => {
      if (!cancelled) setLocalRecognition(status);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const update = () => setLocalVoice(!!pickVoice(lang, true));
    update();
    window.speechSynthesis.addEventListener?.("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener?.("voiceschanged", update);
  }, [lang]);

  const speak = useCallback((text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis || !text) return;
    const { lang: l, requireLocal: local } = latest.current;
    const voice = pickVoice(l, local);
    if (voice === null) return; // no local voice and remote voices are not allowed
    lastSpoken.current = text;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = l;
    if (voice) utterance.voice = voice;
    // Ignore what the microphone hears while we talk (avoids reacting to our own voice).
    speakingUntil.current = Date.now() + 60_000;
    utterance.onend = utterance.onerror = () => {
      speakingUntil.current = Date.now() + 400;
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, []);

  const cancelSpeech = useCallback(() => {
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    speakingUntil.current = 0;
  }, []);

  const handleCommand = useCallback(
    (command: VoiceCommand) => {
      const { fen: f, variant: v, locale: loc, speakFeedback: talk, onCommand: cb } = latest.current;
      const es = loc === "es";
      if (talk) {
        switch (command.type) {
          case "ambiguous":
            speak(`${es ? "Ambiguo" : "Ambiguous"}: ${command.options.map((s) => describeMove(s, loc)).join(es ? " o " : " or ")}.`);
            break;
          case "illegal":
            speak(es ? `Movimiento no válido: ${command.heard}.` : `Not a legal move: ${command.heard}.`);
            break;
          case "unknown":
            speak(es ? `No entendí: ${command.heard}. Di ayuda para ver los comandos.` : `I didn't understand: ${command.heard}. Say help for commands.`);
            break;
          case "describe":
            speak(describePosition(f, v, loc));
            break;
          case "square":
            speak(describeSquare(f, command.square, loc));
            break;
          case "legalMoves": {
            try {
              const pos = Position.fromFen(f, v);
              const sans = pos.legalMoves().map((m) => makeSan(pos, m));
              const shown = sans.slice(0, 12).map((s) => describeMove(s, loc)).join(", ");
              speak(
                es
                  ? `${sans.length} movimientos posibles${sans.length ? `: ${shown}` : ""}${sans.length > 12 ? ", y más" : ""}.`
                  : `${sans.length} legal moves${sans.length ? `: ${shown}` : ""}${sans.length > 12 ? ", and more" : ""}.`,
              );
            } catch {
              speak(es ? "Posición no válida." : "Invalid position.");
            }
            break;
          }
          case "help":
            speak(HELP[loc]);
            break;
          case "repeat":
            if (lastSpoken.current) speak(lastSpoken.current);
            break;
          case "stop":
            speak(es ? "Voz desactivada." : "Voice control off.");
            break;
        }
      }
      cb?.(command);
    },
    [speak],
  );

  const stop = useCallback(() => {
    wantListening.current = false;
    recognition.current?.abort();
    recognition.current = null;
    setListening(false);
  }, []);

  const start = useCallback(async () => {
    const SR = getRecognition();
    const loc = latest.current.locale;
    if (!SR) {
      setError(ERRORS[loc].unsupported);
      return;
    }
    if (recognition.current || starting.current) return;
    const { lang: l, requireLocal: local } = latest.current;
    if (local) {
      starting.current = true;
      let status: LocalAvailability;
      try {
        status = await checkLocal(SR, l);
        if (status === "downloadable" || status === "downloading") {
          // First use of this language: download the on-device model (start() runs from a click,
          // which is the user gesture the browser requires), then continue.
          setError(null);
          setLocalRecognition("downloading");
          await installModel(SR, l);
          status = await checkLocal(SR, l);
        }
      } finally {
        starting.current = false;
      }
      setLocalRecognition(status);
      if (status !== "available") {
        setError(
          status === "downloadable" || status === "downloading"
            ? loc === "es"
              ? `No se pudo descargar el modelo de voz local (${l}). Inténtalo de nuevo.`
              : `Couldn't download the local speech model (${l}). Try again.`
            : ERRORS[loc]["local-unavailable"],
        );
        return;
      }
    }
    const rec = new SR();
    rec.lang = l;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    if (local) {
      if ("processLocally" in rec || typeof SR.available === "function") rec.processLocally = true;
      else rec.mode = "ondevice-only";
    }
    rec.onresult = (event) => {
      if (Date.now() < speakingUntil.current) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const alternatives = Array.from({ length: result.length }, (_, k) => result[k]?.transcript ?? "").filter(Boolean);
        setTranscript(alternatives[0] ?? "");
        if (!result.isFinal) continue;
        const { fen: f, variant: v, locale: lc } = latest.current;
        const commands = alternatives.map((a) => parseVoiceCommand(a, f, v, lc));
        const best =
          commands.find((c) => c.type === "move") ??
          commands.find((c) => c.type !== "unknown" && c.type !== "illegal") ??
          commands[0];
        if (!best) continue;
        if (best.type === "stop") {
          handleCommand(best);
          stop();
          return;
        }
        handleCommand(best);
      }
    };
    rec.onerror = (event) => {
      if (event.error === "no-speech" || event.error === "aborted") return;
      setError(ERRORS[latest.current.locale][event.error] ?? event.error);
      if (event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "language-not-supported") {
        wantListening.current = false;
      }
    };
    rec.onend = () => {
      // Browsers end continuous sessions after silence; keep listening until stopped.
      if (wantListening.current && recognition.current === rec) {
        try {
          rec.start();
          return;
        } catch {
          /* fall through */
        }
      }
      if (recognition.current === rec) recognition.current = null;
      setListening(false);
    };
    setError(null);
    wantListening.current = true;
    recognition.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch (e) {
      recognition.current = null;
      wantListening.current = false;
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [handleCommand, stop]);

  const toggle = useCallback(() => {
    if (wantListening.current) stop();
    else void start();
  }, [start, stop]);

  const installLocalModel = useCallback(async () => {
    const SR = getRecognition();
    if (!SR) return false;
    const l = latest.current.lang;
    setLocalRecognition("downloading");
    const ok = await installModel(SR, l);
    setLocalRecognition(await checkLocal(SR, l));
    return ok;
  }, []);

  useEffect(
    () => () => {
      wantListening.current = false;
      recognition.current?.abort();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    },
    [],
  );

  return {
    supported,
    localRecognition,
    localVoice,
    listening,
    transcript,
    error,
    lang,
    start,
    stop,
    toggle,
    installLocalModel,
    speak,
    cancelSpeech,
  };
}
