import React from "react";
import { createRoot } from "react-dom/client";
import { installTheme } from "./lib/theme.mjs";
import { applyLookAndTheme, SkinCheckoutNotice } from "./scrimmage-shared.jsx";
import App, { SprayDemoPage, SharedCardPage } from "./basepath-player-app.jsx";
import { cardIdFromSearch } from "./lib/shared-card.mjs";
// ?spraydemo=1 shows the spray chart preview with made-up hits (no login, no Firebase).
installTheme(); // theme colours as CSS variables, set once at app start
applyLookAndTheme("player"); // saved dark / light mode and skin (Dec 20)
// ?card=<id> shows a shared player card (no login), Dec 20.
const sharedCardId = cardIdFromSearch(location.search);
createRoot(document.getElementById("root")).render(sharedCardId ? <SharedCardPage cardId={sharedCardId} /> : /[?&]spraydemo=1/.test(location.search) ? <SprayDemoPage /> : <><App /><SkinCheckoutNotice /></>);
