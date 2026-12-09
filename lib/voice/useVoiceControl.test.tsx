// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STANDARD_FEN } from "../chess/variants";
import { useVoiceControl } from "./useVoiceControl";

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  static status = "available";
  static available = vi.fn(async () => FakeRecognition.status);
  static install = vi.fn(async () => {
    FakeRecognition.status = "available";
    return true;
  });
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  processLocally = false;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.instances.push(this);
  }
  /** Simulate the browser delivering a final transcript. */
  say(text: string) {
    const result = Object.assign([{ transcript: text }], { isFinal: true });
    this.onresult?.({ resultIndex: 0, results: [result] });
  }
}

beforeEach(() => {
  FakeRecognition.instances = [];
  FakeRecognition.status = "available";
  FakeRecognition.available.mockClear();
  FakeRecognition.install.mockClear();
  (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FakeRecognition;
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
});

const setup = (onCommand = vi.fn(), requireLocal = true) =>
  renderHook(() => useVoiceControl({ fen: STANDARD_FEN, locale: "es", lang: "es-ES", onCommand, requireLocal }));

describe("useVoiceControl", () => {
  it("downloads the on-device model on first use, then listens locally", async () => {
    FakeRecognition.status = "downloadable";
    const { result } = setup();
    await act(() => result.current.start());
    expect(FakeRecognition.install).toHaveBeenCalledWith({ langs: ["es-ES"], processLocally: true });
    expect(result.current.error).toBeNull();
    expect(result.current.listening).toBe(true);
    expect(result.current.localRecognition).toBe("available");
    const rec = FakeRecognition.instances[0];
    expect(rec.processLocally).toBe(true);
    expect(rec.lang).toBe("es-ES");
    expect(rec.start).toHaveBeenCalledTimes(1);
  });

  it("reports a failed download instead of starting", async () => {
    FakeRecognition.status = "downloadable";
    FakeRecognition.install.mockImplementationOnce(async () => false);
    const { result } = setup();
    await act(() => result.current.start());
    expect(result.current.listening).toBe(false);
    expect(result.current.error).toContain("No se pudo descargar el modelo de voz local (es-ES)");
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it("never records when on-device recognition is unavailable", async () => {
    FakeRecognition.status = "unavailable";
    const { result } = setup();
    await act(() => result.current.start());
    expect(result.current.listening).toBe(false);
    expect(result.current.error).toContain("nada se envía a servidores");
    expect(FakeRecognition.instances).toHaveLength(0);
  });

  it("can opt into cloud recognition", async () => {
    FakeRecognition.status = "unavailable";
    const { result } = setup(vi.fn(), false);
    await act(() => result.current.start());
    expect(result.current.listening).toBe(true);
    expect(FakeRecognition.instances[0].processLocally).toBe(false);
  });

  it("turns speech into moves and commands", async () => {
    const onCommand = vi.fn();
    const { result } = setup(onCommand);
    await act(() => result.current.start());
    act(() => FakeRecognition.instances[0].say("caballo efe tres"));
    expect(onCommand).toHaveBeenLastCalledWith(expect.objectContaining({ type: "move", san: "Nf3" }));
    act(() => FakeRecognition.instances[0].say("atrás"));
    expect(onCommand).toHaveBeenLastCalledWith({ type: "previous" });
    act(() => FakeRecognition.instances[0].say("deja de escuchar"));
    expect(result.current.listening).toBe(false);
  });
});
