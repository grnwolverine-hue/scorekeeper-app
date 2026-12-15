import React from "react";
import { createRoot } from "react-dom/client";
import { installTheme } from "./lib/theme.mjs";
import App, { SprayDemoPage } from "./basepath-player-app.jsx";
// ?spraydemo=1 shows the spray chart preview with made-up hits (no login, no Firebase).
installTheme(); // theme colours as CSS variables, set once at app start
createRoot(document.getElementById("root")).render(/[?&]spraydemo=1/.test(location.search) ? <SprayDemoPage /> : <App />);
