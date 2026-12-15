import React from "react";
import { createRoot } from "react-dom/client";
import { installTheme } from "./lib/theme.mjs";
import App, { initLocations } from "./scorekeeper-live-game.jsx";
initLocations();
installTheme(); // theme colours as CSS variables, set once at app start
createRoot(document.getElementById("root")).render(<App />);
