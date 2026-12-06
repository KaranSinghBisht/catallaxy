import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { reloadOnce } from "./lib/staleBuild";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/floor.css";
import "./styles/pages.css";

// Vite's own signal that a part loaded on demand did not arrive: the build this tab holds has been replaced.
window.addEventListener("vite:preloadError", () => void reloadOnce());

const root = document.getElementById("root");
if (root === null) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
