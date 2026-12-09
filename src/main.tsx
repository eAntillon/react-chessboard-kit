import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Same as `import "react-chessboard-kit/style.css"` in an app that installs the package.
import "../lib/css/base.css";
import "../lib/css/pieces.css";
import "./index.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
