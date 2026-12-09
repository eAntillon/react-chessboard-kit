export type ShapeColor = "green" | "red" | "blue" | "yellow";

/** An arrow (`from` → `to`) or, when `to` is omitted or equal to `from`, a circle. */
export interface Shape {
  from: string;
  to?: string;
  color?: ShapeColor;
}

export type Orientation = "white" | "black";

export type Locale = "en" | "es";

export type ChessboardTheme =
  | "default"
  | "coral"
  | "dusk"
  | "marine"
  | "wheat"
  | "emerald"
  | "sandcastle";
