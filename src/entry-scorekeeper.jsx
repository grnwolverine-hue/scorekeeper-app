import React from "react";
import { createRoot } from "react-dom/client";
import App, { initLocations } from "./scorekeeper-live-game.jsx";
initLocations();
createRoot(document.getElementById("root")).render(<App />);
