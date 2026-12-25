/* Tournament bracket image: full-screen view + save/share as PNG (Dec 15, 2026).
   Shared by Scorekeeper (organizer and coaches) and Basepath (players). The caller passes the
   tournament doc and the live results; this file never talks to Firestore. */
import React, { useState, useMemo, useEffect } from "react";
import { X, Plus, Minus } from "lucide-react";
import { C, getThemeHex, INK_ON_GOLD, DIAMOND_HQ_PLATE_LOGO, useLook } from "./scrimmage-shared.jsx";
import { SKINS_ON, ownsSkin, skinTileUrl } from "./lib/look.mjs";
import { buildBracketSVG, buildFieldScheduleSVG } from "./lib/bracket-image.mjs";
import { stageList, withStage } from "./lib/tournament-stages.mjs";
import { resolveTheme, themeVarStyle, LIGHT_THEME } from "./lib/theme.mjs";
import { brandThemeOverrides } from "./lib/brand.mjs";

// The tournament's own colours (Dec 16): the picture and the viewer around it use tournament.brand,
// whatever screen opened it (a coach's team colours, a player's Basepath colours). None = DiamondHQ gold.
// Follows the viewer's light / dark mode (Jamie, Dec 24: "the bracket images don't follow light/dark mode").
const tourTheme = (t, mode = "dark") =>
  mode === "light" ? { ...LIGHT_THEME, ...brandThemeOverrides(t && t.brand, "light") } : brandThemeOverrides(t && t.brand, "dark");

const fileSafe = (s) => String(s || "bracket").replace(/[^A-Za-z0-9 _.-]+/g, "").trim().replace(/\s+/g, "-") || "bracket";

// view: "rr" | "elim" (one stage) | "fields" (every stage by field) | "bracket" (whatever bracketType holds)
// stacked: pools one above the other (upright phone, Dec 20). The saved picture matches what's on screen.
export function bracketImage(tournament, results, schedule, view = "bracket", stacked = false, skinDataUrl = "", mode = "dark") {
  const stages = stageList(tournament);
  const st = stages.find((x) => x.key === view);
  if (st) tournament = withStage(tournament, st);
  const today = new Date().toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
  return (view === "fields" ? buildFieldScheduleSVG : buildBracketSVG)({
    stages: view === "fields" ? stages : undefined,
    type: tournament.bracketType,
    data: tournament.bracketData,
    results: results || {},
    schedule: schedule || {},
    gameLengthMin: tournament.gameLengthMin,
    day: { lastStart: tournament.dayLastStart, firstStart: tournament.dayFirstStart },
    umps: tournament.umps || {},
    title: tournament.name || "Tournament",
    subtitle: `Updated ${today}`,
    colors: resolveTheme(tourTheme(tournament, mode)),
    logoDataUrl: DIAMOND_HQ_PLATE_LOGO,
    stacked,
    skinDataUrl,
  });
}

// SVG → PNG at 2x (sharp on phones). Kept under ~16M pixels so older phones can draw it.
export function svgToPngBlob({ svg, width, height }) {
  return new Promise((resolve, reject) => {
    const scale = Math.max(1, Math.min(2, Math.sqrt(16e6 / (width * height))));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the picture."))), "image/png");
    };
    img.onerror = () => reject(new Error("Couldn't draw the bracket."));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

// The viewer's own dark skin for the area they're in (the picture is always drawn dark), as a data: URL so it
// survives the SVG → PNG step (Dec 24; exports carry the exporter's personal options). "" = no skin.
function useExportSkin() {
  const [look, , area] = useLook();
  const mode = look && look.mode === "light" ? "light" : "dark";
  const id = SKINS_ON && look && look.skins && look.skins[area] ? look.skins[area][mode] : null;
  const owned = !!id && ownsSkin(id);
  const [dataUrl, setDataUrl] = useState("");
  useEffect(() => {
    let live = true;
    if (!owned) { setDataUrl(""); return undefined; }
    fetch(skinTileUrl(id, mode))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("no tile"))))
      .then((blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); }))
      .then((u) => live && setDataUrl(String(u)))
      .catch(() => live && setDataUrl(""));
    return () => { live = false; };
  }, [id, owned, mode]);
  return dataUrl;
}

export function BracketImageViewer({ tournament, results, schedule, onClose }) {
  const [zoom, setZoom] = useState(1);
  const skinDataUrl = useExportSkin();
  const [lookNow] = useLook();
  const mode = lookNow && lookNow.mode === "light" ? "light" : "dark";
  const stages = stageList(tournament);
  const [view, setView] = useState(() => {
    const st = stages.find((x) => x.type === tournament.bracketType);
    return st ? st.key : stages[0] ? stages[0].key : "bracket";
  }); // rr | elim | fields
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  // Landscape = full screen (Jamie, Dec 15): only the picture, fitted to the screen, and the browser's
  // full-screen mode where the phone allows it. Back to normal when the phone turns upright.
  const [landscape, setLandscape] = useState(() => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(orientation: landscape)").matches && window.innerHeight < 600);
  // Upright phone (narrow window): pools stack, A on top (Jamie, Dec 20). Turned sideways: side by side.
  const isNarrow = () => typeof window !== "undefined" && window.innerWidth < 700;
  const [narrow, setNarrow] = useState(isNarrow);
  useEffect(() => {
    const onSize = () => setNarrow(isNarrow());
    window.addEventListener("resize", onSize);
    return () => window.removeEventListener("resize", onSize);
  }, []);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia("(orientation: landscape)");
    const onChange = () => {
      const on = mq.matches && window.innerHeight < 600; // phones, not desktop windows
      setLandscape(on);
      try {
        if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
        if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } catch (e) {
        /* full-screen not allowed here; the picture still fills the window */
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
    window.addEventListener("resize", onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", onChange);
      else if (mq.removeListener) mq.removeListener(onChange);
      window.removeEventListener("resize", onChange);
      try {
        if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } catch (e) {
        /* ignore */
      }
    };
  }, []);
  const built = useMemo(() => {
    try {
      return { ...bracketImage(tournament, results, schedule, view, narrow && !landscape, skinDataUrl, mode), error: null };
    } catch (err) {
      return { error: err.message || "Couldn't draw the bracket." };
    }
  }, [tournament, results, schedule, view, narrow, landscape, skinDataUrl, mode]);
  const src = built.svg ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(built.svg) : null;
  const count = Object.keys(results || {}).length;

  async function saveOrShare() {
    setBusy(true);
    setStatus(null);
    try {
      const blob = await svgToPngBlob(built);
      const name = `${fileSafe(tournament.name)}-${view === "fields" ? "schedule" : view === "rr" ? "round-robin" : "bracket"}.png`;
      const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `${tournament.name || "Tournament"} bracket` });
          setStatus("Shared.");
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return; // they closed the share sheet
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setStatus("Saved to your downloads.");
    } catch (err) {
      setStatus(err.message || "Couldn't save the picture.");
    } finally {
      setBusy(false);
    }
  }

  const btn = { background: C.surfaceAlt, color: C.chalk, border: "1px solid " + C.border, fontFamily: "Inter" };
  if (landscape && src) {
    return (
      <div style={{ ...themeVarStyle(tourTheme(tournament, mode)), background: C.bg }} className="fixed inset-0 z-[200]" data-testid="bracket-image-viewer" data-landscape="1">
        <div className="w-full h-full overflow-auto" style={{ WebkitOverflowScrolling: "touch" }}>
          <img
            src={src}
            alt={`${tournament.name || "Tournament"} ${view === "fields" ? "schedule" : "bracket"}`}
            style={zoom === 1 ? { width: "100%", height: "100%", objectFit: "contain", display: "block" } : { width: `${zoom * 100}%`, maxWidth: "none", height: "auto", display: "block" }}
            onDoubleClick={() => setZoom((z) => (z === 1 ? 2 : 1))}
          />
        </div>
        <button onClick={onClose} style={{ background: C.surfaceAlt, color: C.chalk, border: "1px solid " + C.border, opacity: 0.85 }} className="absolute top-2 right-2 rounded-lg p-2" aria-label="Close">
          <X size={18} />
        </button>
      </div>
    );
  }
  return (
    <div style={{ ...themeVarStyle(tourTheme(tournament, mode)), background: C.bg }} className="fixed inset-0 z-[200] flex flex-col" data-testid="bracket-image-viewer">
      <div style={{ borderBottom: "1px solid " + C.border }} className="flex items-center gap-2 px-3 py-2">
        <button onClick={onClose} style={btn} className="rounded-lg p-2" aria-label="Close">
          <X size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <div style={{ color: C.chalk, fontFamily: "Inter" }} className="text-sm font-semibold truncate">
            {tournament.name || "Tournament"} bracket
          </div>
          <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs">
            {count ? `${count} result${count === 1 ? "" : "s"} in · updates live` : "No results yet · updates live"}
          </div>
        </div>
        <button onClick={() => setZoom((z) => Math.max(0.25, +(z / 1.25).toFixed(2)))} style={btn} className="rounded-lg p-2" aria-label="Zoom out">
          <Minus size={18} />
        </button>
        <button onClick={() => setZoom((z) => Math.min(4, +(z * 1.25).toFixed(2)))} style={btn} className="rounded-lg p-2" aria-label="Zoom in">
          <Plus size={18} />
        </button>
      </div>
      <div className="flex gap-2 px-3 pt-2">
        {[
          ...(stages.length ? stages.map((x) => [x.key, x.key === "rr" ? "Round robin" : "Playoffs"]) : [["bracket", "Bracket"]]),
          ["fields", "By field"],
        ].map(([k, label]) => (
          <button
            key={k}
            onClick={() => setView(k)}
            style={view === k ? { background: C.gold, color: INK_ON_GOLD, fontFamily: "Inter" } : btn}
            className="flex-1 rounded-lg py-2 text-sm font-semibold"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-auto" style={{ WebkitOverflowScrolling: "touch" }}>
        {built.error ? (
          <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="p-6 text-sm text-center">
            {built.error}
          </div>
        ) : (
          <img
            src={src}
            alt={`${tournament.name || "Tournament"} bracket`}
            // zoom 1 = fit the screen width; zoom in to read, then scroll around
            style={{ width: `calc(${zoom * 100}% )`, maxWidth: "none", height: "auto", display: "block" }}
          />
        )}
      </div>
      <div style={{ borderTop: "1px solid " + C.border }} className="px-3 py-3">
        {status && (
          <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs mb-2 text-center">
            {status}
          </div>
        )}
        <button
          onClick={saveOrShare}
          disabled={busy || !!built.error}
          style={{ background: C.gold, color: INK_ON_GOLD, fontFamily: "Inter" }}
          className="w-full rounded-xl py-3.5 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? "Making picture…" : "Save or share picture"}
        </button>
      </div>
    </div>
  );
}

// "Bracket image" button for anyone in the tournament (coaches in Scorekeeper, players in Basepath).
// Each app passes its own Firestore db and functions, so this file has no Firebase import of its own.
// Loads the tournament when tapped and follows results and game times live while the picture is open.
export function TournamentBracketButton({ db, fs, tournamentId, name, label }) {
  const [open, setOpen] = useState(false);
  const [tournament, setTournament] = useState(null);
  const [results, setResults] = useState({});
  const [schedule, setSchedule] = useState({});
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const unsubs = [];
    (async () => {
      try {
        const snap = await fs.getDoc(fs.doc(db, "tournaments", tournamentId));
        if (cancelled) return;
        if (!snap.exists() || !snap.data().bracketData) {
          setMsg("The organizer hasn't made the bracket yet.");
          setOpen(false);
          return;
        }
        setTournament({ id: tournamentId, ...snap.data() });
        const follow = (sub, set) =>
          unsubs.push(
            fs.onSnapshot(
              fs.collection(db, "tournaments", tournamentId, sub),
              (s) => {
                const m = {};
                s.docs.forEach((d) => (m[d.id] = d.data()));
                set(m);
              },
              (err) => console.error(`Tournament ${sub} load failed:`, err)
            )
          );
        follow("gameResults", setResults);
        follow("schedule", setSchedule);
      } catch (err) {
        console.error("Tournament load failed:", err);
        if (!cancelled) {
          setMsg("Couldn't load the bracket. Check your connection and try again.");
          setOpen(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [open, tournamentId]);
  return (
    <>
      <button
        onClick={() => {
          setMsg(null);
          setOpen(true);
        }}
        style={{ background: C.surfaceAlt, color: C.gold, border: "1px solid " + C.goldEdge, fontFamily: "Inter" }}
        className="w-full rounded-xl py-3 text-sm font-semibold"
      >
        {label || `${name || "Tournament"} bracket`}
      </button>
      {msg && (
        <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs mt-1 text-center">
          {msg}
        </div>
      )}
      {open && tournament && <BracketImageViewer tournament={tournament} results={results} schedule={schedule} onClose={() => setOpen(false)} />}
    </>
  );
}
