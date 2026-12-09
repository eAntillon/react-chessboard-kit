import { useEffect, useState } from "react";
import {
  AnalysisBoard,
  type ChessboardTheme,
  type Locale,
  VARIANT_NAMES,
  type VariantName,
  chess960Fen,
  randomChess960Fen,
  useAnalysis,
  variantTitle,
} from "../lib";

const SAMPLE_PGN = `[Event "Opera Game"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 { [%cal Gd4e5,Rg4f3] } 4. dxe5 Bxf3 5. Qxf3 dxe5
6. Bc4 Nf6 7. Qb3 Qe7 (7... Qd7 8. Qxb7 Qc6 9. Bb5) 8. Nc3 c6 9. Bg5 b5
10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6
15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

const T = {
  en: {
    title: "Chess analysis",
    tagline: "Explore variations, annotate positions, and play with on-device voice control.",
    options: "Board settings",
    variant: "Variant",
    theme: "Theme",
    language: "Language",
    newGame: "New game",
    random960: "Random 960",
    position: "Position #",
    pgn: "Game notation",
    pgnLabel: "PGN",
    pgnPlaceholder: "Paste a PGN, for example 1. e4 e5 2. Nf3 *",
    loadPgn: "Load PGN",
    sample: "Explore the Opera Game",
    copyPgn: "Copy PGN",
    copied: "PGN copied.",
    copyFallback: "The PGN is ready to copy from the text area.",
    pgnLoaded: "Game loaded.",
    fen: "Board position",
    currentFen: "Current FEN",
    fenInput: "FEN to load",
    fenPlaceholder: "Paste a FEN",
    loadFen: "Load FEN",
    fenLoaded: "Position loaded.",
    tips: "Keyboard, annotations and voice commands",
    tipList: [
      "Drag or click to move. Right-click or right-drag draws circles and arrows (Shift: red, Alt: blue, Shift+Alt: yellow); they are saved in the PGN.",
      "Playing a different move from an earlier position creates a variation.",
      "Tab into the board and use the arrow keys to move between squares. Enter picks up and drops a piece. With focus on the analysis controls, ← and → step through the moves.",
      "Voice: say “knight f3”, “e4”, “castle kingside”, “back”, “position” or “help”. It only starts if your browser recognizes speech on-device.",
    ],
  },
  es: {
    title: "Tablero de análisis",
    tagline: "Explora variantes, anota posiciones y juega con control por voz local.",
    options: "Ajustes del tablero",
    variant: "Variante",
    theme: "Tema",
    language: "Idioma",
    newGame: "Nueva partida",
    random960: "960 aleatorio",
    position: "Posición n.º",
    pgn: "Notación de la partida",
    pgnLabel: "PGN",
    pgnPlaceholder: "Pega un PGN, por ejemplo 1. e4 e5 2. Nf3 *",
    loadPgn: "Cargar PGN",
    sample: "Explorar la Partida de la Ópera",
    copyPgn: "Copiar PGN",
    copied: "PGN copiado.",
    copyFallback: "El PGN está listo para copiar desde el campo de texto.",
    pgnLoaded: "Partida cargada.",
    fen: "Posición del tablero",
    currentFen: "FEN actual",
    fenInput: "FEN para cargar",
    fenPlaceholder: "Pega un FEN",
    loadFen: "Cargar FEN",
    fenLoaded: "Posición cargada.",
    tips: "Teclado, anotaciones y comandos de voz",
    tipList: [
      "Arrastra o haz clic para mover. Clic derecho (o arrastrar con clic derecho) dibuja círculos y flechas (Shift: rojo, Alt: azul, Shift+Alt: amarillo); se guardan en el PGN.",
      "Jugar otra jugada desde una posición anterior crea una variante.",
      "Entra al tablero con Tab y recorre las casillas con las flechas. Enter toma y suelta la pieza. Con el foco en los controles de análisis, ← y → recorren las jugadas.",
      "Voz: di «caballo efe tres», «e cuatro», «enroque corto», «atrás», «posición» o «ayuda». Solo se activa si tu navegador reconoce la voz en el dispositivo.",
    ],
  },
} as const;

const THEMES: Record<ChessboardTheme, Record<Locale, string>> = {
  default: { en: "Classic", es: "Clásico" },
  coral: { en: "Coral", es: "Coral" },
  dusk: { en: "Dusk", es: "Ocaso" },
  marine: { en: "Marine", es: "Marino" },
  wheat: { en: "Wheat", es: "Trigo" },
  emerald: { en: "Emerald", es: "Esmeralda" },
  sandcastle: { en: "Sandcastle", es: "Arena" },
};

const initialLocale: Locale = typeof navigator !== "undefined" && navigator.language.startsWith("es") ? "es" : "en";

export default function App() {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [theme, setTheme] = useState<ChessboardTheme>("default");
  const [pgnText, setPgnText] = useState("");
  const [fenText, setFenText] = useState("");
  const [message, setMessage] = useState<{ editor: "pgn" | "fen"; text: string; error?: boolean } | null>(null);
  const [position960, setPosition960] = useState(518);
  const analysis = useAnalysis();
  const t = T[locale];

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const newGame = (variant: VariantName) => {
    setMessage(null);
    if (variant === "chess960") {
      const { id, fen } = randomChess960Fen();
      setPosition960(id);
      analysis.loadFen(fen, "chess960");
    } else {
      analysis.reset(variant);
    }
  };

  const loadPgn = (pgn: string) => {
    try {
      analysis.loadPgn(pgn);
      setMessage({ editor: "pgn", text: t.pgnLoaded });
    } catch (e) {
      setMessage({ editor: "pgn", text: e instanceof Error ? e.message : String(e), error: true });
    }
  };

  const loadFen = () => {
    try {
      analysis.loadFen(fenText.trim(), analysis.variant);
      setMessage({ editor: "fen", text: t.fenLoaded });
    } catch (e) {
      setMessage({ editor: "fen", text: e instanceof Error ? e.message : String(e), error: true });
    }
  };

  const copyPgn = async () => {
    const pgn = analysis.toPgn();
    setPgnText(pgn);
    try {
      await navigator.clipboard.writeText(pgn);
      setMessage({ editor: "pgn", text: t.copied });
    } catch {
      setMessage({ editor: "pgn", text: t.copyFallback });
    }
  };

  return (
    <>
      <header className="masthead">
        <div className="masthead-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <span className="rck-piece" data-piece="wN" />
            </span>
            <span>React Chessboard Kit</span>
          </div>
          <div className="masthead-actions">
            <label className="field">
              <span className="rck-sr-only">{t.language}</span>
              <select value={locale} onChange={(e) => {
                setLocale(e.target.value as Locale);
                setMessage(null);
              }}>
                <option value="es" lang="es">Español</option>
                <option value="en" lang="en">English</option>
              </select>
            </label>
            <a className="source-link" href="https://github.com/eAntillon/react-chessboard-kit">GitHub</a>
          </div>
        </div>
      </header>
      <main className="page">
        <div className="intro">
          <div>
            <h1>{t.title}</h1>
            <p className="tagline">{t.tagline}</p>
          </div>
          <button type="button" className="rck-btn sample-button" onClick={() => {
            setPgnText(SAMPLE_PGN);
            loadPgn(SAMPLE_PGN);
          }}>
            {t.sample}
          </button>
        </div>

        <section className="toolbar" aria-label={t.options}>
          <label className="field">
            <span>{t.variant}</span>
            <select value={analysis.variant} onChange={(e) => newGame(e.target.value as VariantName)}>
              {VARIANT_NAMES.map((v) => (
                <option key={v} value={v}>
                  {variantTitle(v, locale)}
                </option>
              ))}
            </select>
          </label>
          {analysis.variant === "chess960" && (
            <>
              <label className="field">
                <span>{t.position}</span>
                <input
                  type="number"
                  min={0}
                  max={959}
                  value={position960}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(959, Number(e.target.value) || 0));
                    setPosition960(n);
                    analysis.loadFen(chess960Fen(n), "chess960");
                  }}
                />
              </label>
              <button type="button" className="rck-btn" onClick={() => newGame("chess960")}>
                {t.random960}
              </button>
            </>
          )}
          <label className="field">
            <span>{t.theme}</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value as ChessboardTheme)}>
              {Object.entries(THEMES).map(([name, label]) => (
                <option key={name} value={name}>
                  {label[locale]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="rck-btn new-game" onClick={() => newGame(analysis.variant)}>
            {t.newGame}
          </button>
        </section>

        <AnalysisBoard analysis={analysis} theme={theme} locale={locale} voice />

        <div className="io">
          <div className="panel">
            <h2>{t.pgn}</h2>
            <label className="field">
              <span>{t.pgnLabel}</span>
              <textarea
                className="mono"
                rows={5}
                value={pgnText}
                placeholder={t.pgnPlaceholder}
                onChange={(e) => {
                  setPgnText(e.target.value);
                  if (message?.editor === "pgn") setMessage(null);
                }}
                spellCheck={false}
              />
            </label>
            <div className="row">
              <button type="button" className="rck-btn import-button" onClick={() => loadPgn(pgnText)} disabled={!pgnText.trim()}>
                {t.loadPgn}
              </button>
              <button type="button" className="rck-btn" onClick={copyPgn}>
                {t.copyPgn}
              </button>
            </div>
            <div className="message" role="status" data-error={message?.error}>
              {message?.editor === "pgn" && message.text}
            </div>
          </div>
          <div className="panel">
            <h2>{t.fen}</h2>
            <label className="field">
              <span>{t.currentFen}</span>
              <input className="mono" value={analysis.fen} readOnly onFocus={(e) => e.target.select()} />
            </label>
            <form onSubmit={(e) => {
              e.preventDefault();
              if (fenText.trim()) loadFen();
            }}>
              <label className="field">
                <span>{t.fenInput}</span>
                <input
                  className="mono"
                  placeholder={t.fenPlaceholder}
                  value={fenText}
                  onChange={(e) => {
                    setFenText(e.target.value);
                    if (message?.editor === "fen") setMessage(null);
                  }}
                  spellCheck={false}
                />
              </label>
              <button type="submit" className="rck-btn import-button" disabled={!fenText.trim()}>{t.loadFen}</button>
            </form>
            <div className="message" role="status" data-error={message?.error}>
              {message?.editor === "fen" && message.text}
            </div>
          </div>
        </div>

        <details className="help">
          <summary>{t.tips}</summary>
          <ul>
            {t.tipList.map((tip) => <li key={tip}>{tip}</li>)}
          </ul>
        </details>
      </main>
    </>
  );
}
