import "./app.css";
import { applyAccent, DEFAULT_ACCENT } from "@bitplane/ui/accent";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { gatewayUrl } from "./gateway";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");
applyAccent(DEFAULT_ACCENT);
createRoot(root).render(<App gatewayUrl={gatewayUrl()} />);
