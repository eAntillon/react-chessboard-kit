import { parseSquare } from "../chess/position";
import type { Orientation, Shape } from "../types";
import { SHAPE_COLORS } from "./colors";
import { squareToDisplay } from "./geometry";

interface ShapesProps {
  shapes: Shape[];
  orientation: Orientation;
}

/** Arrows and circles drawn over the board, in an 8×8 viewBox (1 unit = 1 square). */
export function Shapes({ shapes, orientation }: ShapesProps) {
  if (!shapes.length) return null;
  const center = (name: string): [number, number] | null => {
    const sq = parseSquare(name);
    if (sq === undefined) return null;
    const [col, row] = squareToDisplay(sq, orientation);
    return [col + 0.5, row + 0.5];
  };
  return (
    <svg className="rck-shapes" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
      {shapes.map((shape, i) => {
        const color = SHAPE_COLORS[shape.color ?? "green"];
        const a = center(shape.from);
        if (!a) return null;
        const b = shape.to && shape.to !== shape.from ? center(shape.to) : null;
        if (!b) {
          return (
            <circle key={i} cx={a[0]} cy={a[1]} r={0.45} fill="none" stroke={color} strokeWidth={0.07} opacity={0.8} />
          );
        }
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        const ux = dx / len;
        const uy = dy / len;
        const head = 0.38;
        const width = 0.16;
        const tipX = b[0] - ux * 0.12;
        const tipY = b[1] - uy * 0.12;
        const baseX = tipX - ux * head;
        const baseY = tipY - uy * head;
        const startX = a[0] + ux * 0.25;
        const startY = a[1] + uy * 0.25;
        const px = -uy * head * 0.62;
        const py = ux * head * 0.62;
        return (
          <g key={i} opacity={0.8}>
            <line x1={startX} y1={startY} x2={baseX} y2={baseY} stroke={color} strokeWidth={width} strokeLinecap="round" />
            <polygon points={`${tipX},${tipY} ${baseX + px},${baseY + py} ${baseX - px},${baseY - py}`} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}
