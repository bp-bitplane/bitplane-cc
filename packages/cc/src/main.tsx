import "@wterm/dom/css";
import { applyAccent, DEFAULT_ACCENT } from "@bitplane/ui/accent";
import { RegistryProvider } from "@effect/atom-react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./app.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");
applyAccent(DEFAULT_ACCENT);

createRoot(root).render(
  <RegistryProvider>
    <App />
  </RegistryProvider>,
);
