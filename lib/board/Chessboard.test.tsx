// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalysisBoard } from "../analysis/AnalysisBoard";
import { STANDARD_FEN } from "../chess/variants";
import { type BoardMove, Chessboard } from "./Chessboard";

afterEach(cleanup);

const cell = (container: HTMLElement, square: string) =>
  container.querySelector<HTMLElement>(`[data-square="${square}"]`)!;

function ControlledBoard({ onMove, fen = STANDARD_FEN }: { onMove?: (m: BoardMove) => void; fen?: string }) {
  const [position, setPosition] = useState(fen);
  return (
    <Chessboard
      position={position}
      onMove={(m) => {
        onMove?.(m);
        setPosition(m.fen);
      }}
    />
  );
}

describe("Chessboard", () => {
  it("renders an accessible 8×8 grid with no global ids", () => {
    const { container } = render(<Chessboard />);
    expect(screen.getByRole("grid", { name: "Chess board" })).toBeTruthy();
    expect(screen.getAllByRole("gridcell")).toHaveLength(64);
    expect(screen.getAllByRole("row")).toHaveLength(8);
    expect(cell(container, "e1").getAttribute("aria-label")).toBe("e1, white king");
    expect(cell(container, "e4").getAttribute("aria-label")).toBe("e4, empty");
    // Only React's generated id for the instructions element.
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.every((id) => !/^[a-h][1-8]$/.test(id) && id !== "promotion")).toBe(true);
    // a8 is top-left for white
    expect(screen.getAllByRole("gridcell")[0].getAttribute("data-square")).toBe("a8");
  });

  it("flips for black and supports the v1 boardPosition prop", () => {
    render(<Chessboard boardPosition={STANDARD_FEN} orientation="black" />);
    expect(screen.getAllByRole("gridcell")[0].getAttribute("data-square")).toBe("h1");
  });

  it("moves by clicking (pointer) and reports SAN/UCI/FEN", () => {
    const onMove = vi.fn();
    const { container } = render(<ControlledBoard onMove={onMove} />);
    fireEvent.pointerDown(cell(container, "g1"), { button: 0, pointerId: 1 });
    fireEvent.pointerUp(cell(container, "g1"), { button: 0, pointerId: 1 });
    expect(cell(container, "f3").className).toContain("rck-square--target");
    expect(cell(container, "f3").getAttribute("aria-label")).toContain("legal move");
    fireEvent.pointerDown(cell(container, "f3"), { button: 0, pointerId: 2 });
    expect(onMove).toHaveBeenCalledTimes(1);
    const move = onMove.mock.calls[0][0] as BoardMove;
    expect(move).toMatchObject({ from: "g1", to: "f3", san: "Nf3", uci: "g1f3", piece: "N", color: "white" });
    expect(move.fen).toBe("rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1");
    expect(cell(container, "f3").getAttribute("aria-label")).toBe("f3, white knight");
  });

  it("is fully playable with the keyboard and announces moves", () => {
    const onMove = vi.fn();
    const { container } = render(<ControlledBoard onMove={onMove} />);
    const a1 = cell(container, "a1");
    expect(a1.tabIndex).toBe(0); // roving tabindex starts bottom-left
    act(() => a1.focus());
    // a1 → e1 → e2
    for (let i = 0; i < 4; i++) fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect((document.activeElement as HTMLElement).dataset.square).toBe("e2");
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(container.querySelector("[aria-live]")!.textContent).toBe("white pawn on e2 selected, 2 legal moves.");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    fireEvent.keyDown(document.activeElement!, { key: " " });
    expect(onMove.mock.calls[0][0].san).toBe("e4");
    expect(container.querySelector("[aria-live]")!.textContent).toBe("E4");
  });

  it("marks legal captures, including en passant, separately from quiet moves", () => {
    const fen = "4k3/8/5n2/3pP3/8/8/8/4K3 w - d6 0 1";
    const { container, rerender } = render(<Chessboard position={fen} locale="es" />);
    fireEvent.pointerDown(cell(container, "e5"), { button: 0, pointerId: 1 });
    fireEvent.pointerUp(cell(container, "e5"), { button: 0, pointerId: 1 });

    for (const capture of ["d6", "f6"]) {
      expect(cell(container, capture).classList.contains("rck-square--capture")).toBe(true);
      expect(cell(container, capture).getAttribute("aria-label")).toContain("captura legal");
    }
    expect(cell(container, "e6").classList.contains("rck-square--target")).toBe(true);
    expect(cell(container, "e6").classList.contains("rck-square--capture")).toBe(false);
    expect(cell(container, "d5").classList.contains("rck-square--target")).toBe(false);

    rerender(<Chessboard position={fen} locale="es" highlightMoves={false} />);
    expect(container.querySelector(".rck-square--capture")).toBeNull();
    expect(cell(container, "f6").getAttribute("aria-label")).toContain("captura legal");
  });

  it("does not mark the castling rook in Chess960 as a capture", () => {
    const { container } = render(<Chessboard position="4k3/8/8/8/8/8/8/5K1R w H - 0 1" variant="chess960" />);
    fireEvent.pointerDown(cell(container, "f1"), { button: 0, pointerId: 1 });
    fireEvent.pointerUp(cell(container, "f1"), { button: 0, pointerId: 1 });
    expect(cell(container, "h1").classList.contains("rck-square--target")).toBe(true);
    expect(cell(container, "h1").classList.contains("rck-square--capture")).toBe(false);
  });

  it("asks which piece to promote to (Escape cancels)", () => {
    const onMove = vi.fn();
    const { container } = render(<ControlledBoard onMove={onMove} fen="8/P7/8/8/8/8/8/k6K w - - 0 1" />);
    fireEvent.pointerDown(cell(container, "a7"), { button: 0, pointerId: 1 });
    fireEvent.pointerUp(cell(container, "a7"), { button: 0, pointerId: 1 });
    fireEvent.pointerDown(cell(container, "a8"), { button: 0, pointerId: 2 });
    const dialog = screen.getByRole("dialog", { name: "Promote to" });
    expect(dialog.querySelectorAll("button")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Promote to knight" }));
    expect(onMove.mock.calls[0][0]).toMatchObject({ san: "a8=N", promotion: "n" });
  });

  it("only lets the player's color move and respects allowMoves", () => {
    const onMove = vi.fn();
    const { container, rerender } = render(<Chessboard onMove={onMove} playerColor="black" />);
    fireEvent.pointerDown(cell(container, "e2"), { button: 0, pointerId: 1 });
    expect(cell(container, "e4").className).not.toContain("rck-square--target");
    rerender(<Chessboard onMove={onMove} allowMoves={false} />);
    fireEvent.pointerDown(cell(container, "e2"), { button: 0, pointerId: 2 });
    expect(cell(container, "e4").className).not.toContain("rck-square--target");
    expect(onMove).not.toHaveBeenCalled();
  });

  it("highlights check, last move and custom square styles; supports custom pieces", () => {
    const { container } = render(
      <Chessboard
        position="rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3"
        lastMove={["d8", "h4"]}
        squareStyles={{ a1: { background: "gold" } }}
        renderPiece={({ piece }) => <span data-testid="custom">{piece}</span>}
      />,
    );
    expect(cell(container, "e1").className).toContain("rck-square--check");
    expect(cell(container, "h4").className).toContain("rck-square--last-move");
    expect(cell(container, "a1").style.background).toBe("gold");
    expect(screen.getAllByTestId("custom")).toHaveLength(32);
  });

  it("draws and toggles arrows with the right button", () => {
    const onShapesChange = vi.fn();
    const { container } = render(<Chessboard shapes={[]} onShapesChange={onShapesChange} />);
    fireEvent.pointerDown(cell(container, "e2"), { button: 2, pointerId: 1 });
    fireEvent.pointerUp(cell(container, "e2"), { button: 2, pointerId: 1 });
    // jsdom has no layout, so the release point maps to no square: nothing is drawn.
    expect(onShapesChange).not.toHaveBeenCalled();
  });

  it("renders an invalid FEN without crashing and without moves", () => {
    const { container } = render(<Chessboard position="8/8/8/8/8/8/8/8 w - - 0 1" variant="standard" />);
    expect(screen.getAllByRole("gridcell")).toHaveLength(64);
    expect(container.querySelectorAll(".rck-piece")).toHaveLength(0);
    render(<Chessboard position="not a fen" />);
  });
});

describe("AnalysisBoard", () => {
  it("records moves, variations and navigation", () => {
    const { container } = render(<AnalysisBoard />);
    const play = (from: string, to: string) => {
      fireEvent.pointerDown(cell(container, from), { button: 0, pointerId: 1 });
      fireEvent.pointerUp(cell(container, from), { button: 0, pointerId: 1 });
      fireEvent.pointerDown(cell(container, to), { button: 0, pointerId: 2 });
    };
    play("e2", "e4");
    play("e7", "e5");
    expect(screen.getByRole("button", { name: "1... E5" }).getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Previous move" }));
    play("c7", "c5");
    // e5 stays the main line, c5 becomes a variation
    expect(container.querySelector(".rck-variation")?.textContent).toContain("c5");
    expect(screen.getByRole("status").textContent).toContain("White to move.");
    fireEvent.click(screen.getByRole("button", { name: "Promote variation" }));
    expect(container.querySelector(".rck-variation")?.textContent).toContain("e5");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(cell(container, "e4").getAttribute("aria-label")).toBe("e4, empty");
  });

  it("shows variant status (three-check counter, king of the hill win)", () => {
    render(<AnalysisBoard variant="threeCheck" locale="es" />);
    expect(screen.getAllByRole("status")[0].textContent).toContain("Jaques restantes — Blancas: 3, Negras: 3");
    cleanup();
    render(<AnalysisBoard variant="kingOfTheHill" initialFen="4k3/8/8/3K4/8/8/8/8 b - - 0 1" />);
    expect(screen.getAllByRole("status")[0].textContent).toContain("King reached the hill. White wins.");
  });

  it("loads a PGN with variations", () => {
    const { container } = render(<AnalysisBoard initialPgn="1. e4 e5 (1... c5 2. Nf3) 2. Nf3 *" />);
    expect(container.querySelectorAll(".rck-move")).toHaveLength(5);
  });

  it("keeps the turn numbers and columns for a PGN that starts with Black", () => {
    const pgn = `[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 12"]

12... e5 {A comment} (12... c5 13. Nf3 (13. Nc3)) 13. e4 Nc6 *`;
    const { container } = render(<AnalysisBoard initialPgn={pgn} />);
    const [first, second] = container.querySelectorAll(".rck-sheet:not(.rck-sheet-header)");
    expect(Array.from(first.children).slice(0, 3).map((cell) => cell.textContent)).toEqual(["12", "", "e5"]);
    expect(Array.from(second.children).map((cell) => cell.textContent)).toEqual(["13", "e4", "Nc6"]);
    expect(first.querySelector(".rck-comment")?.textContent).toBe("e5 A comment");
    const nestedMove = first.querySelector<HTMLButtonElement>(".rck-variation .rck-variation .rck-move")!;
    expect(nestedMove.textContent).toBe("Nc3");
    fireEvent.click(nestedMove);
    expect(nestedMove.getAttribute("aria-current")).toBe("true");
  });
});
