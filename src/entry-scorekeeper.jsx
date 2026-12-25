import React from "react";
import { createRoot } from "react-dom/client";
import { installTheme } from "./lib/theme.mjs";
import { applyLookAndTheme, SkinCheckoutNotice } from "./scrimmage-shared.jsx";
import App, { initLocations } from "./scorekeeper-live-game.jsx";
initLocations();
installTheme(); // theme colours as CSS variables, set once at app start
applyLookAndTheme("coach"); // saved dark / light mode and skin (Dec 20)
createRoot(document.getElementById("root")).render(<><App /><SkinCheckoutNotice /></>);
