// ?spraydemo=1 preview of the animated spray chart with made-up hits (no login, no Firebase).
// Seeded generator, so the preview is the same every load. Home runs land over the back fence.
import React from "react";

function demoPoints() {
  const now = new Date();
  const daysAgo = (n) => {
    const d = new Date(now.getTime() - n * 864e5);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  const games = [["Hawks", 2, 1], ["Eagles", 9, 1], ["Owls", 16, 1], ["Bears", 23, 1], ["Wolves", 37, 1], ["Cubs", 51, 1], ["Smash", 64, 1], ["Pounders", 300, 0], ["Catalysts", 310, 0]];
  const pts = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (const [opp, ago, current] of games) {
    const n = 4 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const angle = -48 + rnd() * 96;
      const roll = rnd();
      const c = roll < 0.1 ? "hr" : roll < 0.5 ? "hit" : roll < 0.9 ? "out" : "error";
      const dist = c === "hr" ? 285 + rnd() * 40 : 45 + rnd() * 190;
      const rad = (angle * Math.PI) / 180;
      const x = Math.round(100 + Math.sin(rad) * dist);
      const y = Math.round(178 - Math.cos(rad) * dist);
      pts.push({
        x, y, c,
        o: c === "hr" ? "HR" : c === "hit" ? (rnd() < 0.2 ? "2B" : "1B") : c === "out" ? (rnd() < 0.5 ? "GO" : "FO") : "E",
        date: daysAgo(ago), opp, current: current === 1,
      });
    }
  }
  return pts;
}

export function SprayDemo({ C, SprayChartCard }) {
  return (
    <div style={{ background: C.bg, minHeight: "100vh", padding: 16 }}>
      <div style={{ color: C.gold, fontFamily: "IBM Plex Mono, monospace" }} className="text-xs text-center mb-3">
        PREVIEW — made-up hits, nothing is saved or read from your account
      </div>
      <SprayChartCard points={demoPoints()} />
    </div>
  );
}
