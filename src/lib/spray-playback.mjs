// Animated Basepath spray chart card (My Team tab).
//
// Replaces SprayChartCard. Same data in (`points`), same look, plus:
//   - a window selector (Last 5 games / Last 30 days / This season / Career / Custom range)
//   - Play: clears the field and draws one ball at a time, oldest first, each line
//     growing out from home plate; Pause/Resume, Replay, Skip to end
//   - result chips still filter (changing one mid-play restarts the animation)
//   - prefers-reduced-motion: Play jumps straight to the finished chart
//
// The component is built by a factory so it can be wired two ways:
//   - in tests/harness with stub UI pieces
//   - in the Basepath bundle with the real Card, Eyebrow, field background, etc.
// When the real basepath-player-app.jsx source is available, replace `deps()` with
// normal imports and export SprayChartCard directly.
//
// `deps()` must return: Card, Eyebrow, C (design tokens), INK_ON_GOLD, RESULT_META
// ({hit,hr,out,error} -> {label,color}), OUTCOME_LABELS ({code -> {label}}),
// FieldBackground, HOME_PLATE {x,y}, FRAME {minX,minY,w,h}, clampToFrame(point, FRAME),
// ChevronUp, ChevronDown, useState, useEffect, useRef, useMemo, J (jsx factory),
// Fragment, spw (the spray-window.mjs namespace).

export function makeSprayChartCard(deps) {
  return function SprayChartCard({ points }) {
    const {
      Card, Eyebrow, C, INK_ON_GOLD, RESULT_META, OUTCOME_LABELS, FieldBackground,
      HOME_PLATE, FRAME, clampToFrame, ChevronUp, ChevronDown,
      useState, useEffect, useMemo, J, Fragment, spw,
    } = deps();

    const [open, setOpen] = useState(false);
    const [winId, setWinId] = useState(null);
    const [custom, setCustom] = useState({ from: "", to: "" });
    const [on, setOn] = useState({ hit: true, hr: true, out: true, error: true });
    const [sel, setSel] = useState(null);
    const [mode, setMode] = useState("idle"); // idle | playing | paused | done
    const [clock, setClock] = useState({ key: null, ms: 0 });

    const all = points || [];
    const defaultWin = all.some((p) => p.current) ? "season" : "career";
    const activeWin = winId || defaultWin;

    const windowed = useMemo(
      () => spw.applyWindow(all, { id: activeWin, from: custom.from, to: custom.to }),
      [all, activeWin, custom.from, custom.to]
    );
    const counts = spw.countByResult(windowed);
    const seq = useMemo(() => spw.filterResults(windowed, on), [windowed, on]);
    const n = seq.length;

    // Any change to what is being shown restarts a running/finished animation from zero.
    const seqKey = [activeWin, custom.from, custom.to, on.hit, on.hr, on.out, on.error, n].join("|");
    // The clock is stamped with the key it belongs to, so a stale value from the
    // previous set of balls reads as 0 on the very render the key changes.
    const elapsed = clock.key === seqKey ? clock.ms : 0;
    const setElapsed = (v) =>
      setClock((c) => ({ key: seqKey, ms: typeof v === "function" ? v(c.key === seqKey ? c.ms : 0) : v }));
    useEffect(() => {
      setSel(null);
      setMode((m) => (m === "idle" || n === 0 ? "idle" : "playing"));
    }, [seqKey]);

    // Frame clock: only runs while playing.
    useEffect(() => {
      if (mode !== "playing") return undefined;
      let raf;
      let last = null; // first frame only sets the baseline, so a Resume never jumps
      const tick = (now) => {
        if (last != null) {
          const dt = Math.min(now - last, 250); // a backgrounded tab must not skip balls
          setElapsed((e) => e + dt);
        }
        last = now;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }, [mode, seqKey]);

    const animating = mode === "playing" || mode === "paused";
    const frame = spw.frameAt(n, elapsed);
    useEffect(() => {
      if (mode === "playing" && frame.done) setMode("done");
    }, [mode, frame.done]);

    const prefersReducedMotion = () =>
      typeof window !== "undefined" &&
      !!window.matchMedia &&
      !!window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function play() {
      setSel(null);
      setElapsed(0);
      setMode(prefersReducedMotion() ? "done" : "playing");
    }
    function skip() {
      setElapsed(spw.totalDuration(n));
      setMode("done");
    }
    function toggleCollapse() {
      setMode("idle");
      setElapsed(0);
      setSel(null);
      setOpen((v) => !v);
    }

    const total = all.length;
    const showAll = !animating;
    const drawn = animating ? seq.slice(0, frame.shown) : seq;
    const current = animating && frame.shown > 0 ? seq[frame.shown - 1] : null;
    const selected = showAll && sel != null ? seq[sel] : null;

    const pill = (active) => ({
      background: active ? C.gold : "transparent",
      color: active ? INK_ON_GOLD : C.chalkDim,
      border: `1px solid ${active ? C.gold : C.line}`,
      fontFamily: "Inter",
    });
    const ctl = (primary, disabled) => ({
      background: primary && !disabled ? C.gold : "transparent",
      color: disabled ? C.chalkDim : primary ? INK_ON_GOLD : C.chalk,
      border: `1px solid ${primary && !disabled ? C.gold : C.line}`,
      opacity: disabled ? 0.4 : 1,
      fontFamily: "Inter",
    });

    const label = (p) => (OUTCOME_LABELS[p.o] || {}).label || RESULT_META[p.c].label;
    const caption = (p) => `${label(p)}${p.date ? " · " + spw.shortDate(p.date) : ""}${p.opp ? " vs " + p.opp : ""}`;

    let status;
    if (current) status = `${frame.shown} of ${n} · ${caption(current)}`;
    else if (selected) status = caption(selected);
    else if (windowed.length === 0) status = "No hit locations in this window.";
    else if (n === 0) status = "Nothing to show — turn a result type back on.";
    else if (mode === "done") status = `All ${n} shown. Tap a dot for the game and result.`;
    else status = "Tap Play to watch them drawn one at a time, or tap a dot.";

    return J(
      Card,
      null,
      J(
        "button",
        { onClick: toggleCollapse, className: "w-full flex items-center justify-between", "aria-expanded": open },
        J(Eyebrow, null, "Spray chart"),
        J(
          "span",
          { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "flex items-center gap-1 text-xs" },
          total,
          " ",
          total === 1 ? "location" : "locations",
          open ? J(ChevronUp, { size: 14 }) : J(ChevronDown, { size: 14 })
        )
      ),
      open &&
        (total === 0
          ? J(
              "div",
              { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm mt-2" },
              "No hit locations yet. They show up for games your coach scores in Scorekeeper with the ball location tapped — games scored before this feature won't have any."
            )
          : J(
              "div",
              { className: "mt-2" },
              // Window selector
              J(
                "div",
                { className: "flex flex-wrap gap-2 mb-2", role: "group", "aria-label": "Time window" },
                spw.WINDOW_PRESETS.map((w) =>
                  J(
                    "button",
                    {
                      key: w.id,
                      onClick: () => setWinId(w.id),
                      "aria-pressed": activeWin === w.id,
                      style: pill(activeWin === w.id),
                      className: "rounded-full px-3 py-1 text-xs font-semibold",
                    },
                    w.label
                  )
                )
              ),
              activeWin === "custom" &&
                J(
                  "div",
                  { className: "flex items-center gap-2 mb-2", style: { fontFamily: "Inter", color: C.chalkDim } },
                  J("input", {
                    type: "date",
                    value: custom.from,
                    max: custom.to || undefined,
                    "aria-label": "From date",
                    onChange: (e) => setCustom((c) => ({ ...c, from: e.target.value })),
                    style: { background: C.surfaceAlt, color: C.chalk, border: `1px solid ${C.line}` },
                    className: "rounded-lg px-2 py-1 text-xs min-w-0 flex-1",
                  }),
                  J("span", { className: "text-xs" }, "to"),
                  J("input", {
                    type: "date",
                    value: custom.to,
                    min: custom.from || undefined,
                    "aria-label": "To date",
                    onChange: (e) => setCustom((c) => ({ ...c, to: e.target.value })),
                    style: { background: C.surfaceAlt, color: C.chalk, border: `1px solid ${C.line}` },
                    className: "rounded-lg px-2 py-1 text-xs min-w-0 flex-1",
                  })
                ),
              // Field
              J(
                "div",
                { className: "w-full flex justify-center" },
                J(
                  "svg",
                  {
                    viewBox: `${FRAME.minX} ${FRAME.minY} ${FRAME.w} ${FRAME.h}`,
                    className: "w-full",
                    style: { maxHeight: "52vh" },
                    "data-testid": "spray-svg",
                  },
                  J(FieldBackground, null),
                  drawn.map((D, R) => {
                    const end = clampToFrame(D, FRAME);
                    const color = RESULT_META[D.c].color;
                    const isSel = selected != null && sel === R;
                    const p = animating && R === frame.shown - 1 ? frame.progress : 1;
                    const tip = spw.lerpPoint(HOME_PLATE, end, p);
                    const dim = showAll && sel != null && !isSel;
                    return J(
                      Fragment,
                      { key: R },
                      J("line", {
                        x1: HOME_PLATE.x,
                        y1: HOME_PLATE.y,
                        x2: tip.x,
                        y2: tip.y,
                        stroke: color,
                        strokeWidth: isSel ? 4 : 2.75,
                        strokeOpacity: dim ? 0.35 : 0.9,
                        strokeLinecap: "round",
                        "data-ball": R,
                      }),
                      // Outs are a red X with a white edge (Jamie, Dec 20 mockups; built Dec 24); the rest stay dots.
                      D.c === "out"
                        ? J(
                            "g",
                            { "data-dot": R, strokeLinecap: "round" },
                            J("line", { x1: tip.x - (isSel ? 7 : 5.5), y1: tip.y - (isSel ? 7 : 5.5), x2: tip.x + (isSel ? 7 : 5.5), y2: tip.y + (isSel ? 7 : 5.5), stroke: "#FFFFFF", strokeWidth: 5 }),
                            J("line", { x1: tip.x + (isSel ? 7 : 5.5), y1: tip.y - (isSel ? 7 : 5.5), x2: tip.x - (isSel ? 7 : 5.5), y2: tip.y + (isSel ? 7 : 5.5), stroke: "#FFFFFF", strokeWidth: 5 }),
                            J("line", { x1: tip.x - (isSel ? 7 : 5.5), y1: tip.y - (isSel ? 7 : 5.5), x2: tip.x + (isSel ? 7 : 5.5), y2: tip.y + (isSel ? 7 : 5.5), stroke: color, strokeWidth: 2.6 }),
                            J("line", { x1: tip.x + (isSel ? 7 : 5.5), y1: tip.y - (isSel ? 7 : 5.5), x2: tip.x - (isSel ? 7 : 5.5), y2: tip.y + (isSel ? 7 : 5.5), stroke: color, strokeWidth: 2.6 })
                          )
                        : J("circle", {
                            cx: tip.x,
                            cy: tip.y,
                            r: isSel ? 8 : 6,
                            fill: color,
                            stroke: C.chalk,
                            strokeWidth: "1.5",
                            "data-dot": R,
                          }),
                      showAll &&
                        J("circle", {
                          cx: end.x,
                          cy: end.y,
                          r: "15",
                          fill: "transparent",
                          style: { cursor: "pointer" },
                          "data-hit": R,
                          onClick: () => setSel(isSel ? null : R),
                        })
                    );
                  })
                )
              ),
              J(
                "div",
                {
                  style: { color: C.chalk, fontFamily: "Inter", minHeight: 18 },
                  className: "text-xs text-center mt-1",
                  "aria-live": "polite",
                  "data-testid": "spray-status",
                },
                status
              ),
              // Playback controls
              J(
                "div",
                { className: "flex flex-wrap items-center justify-center gap-2 mt-2", role: "group", "aria-label": "Playback" },
                mode === "playing"
                  ? J("button", { onClick: () => setMode("paused"), style: ctl(true, false), className: "rounded-full px-4 py-2 min-h-[44px] text-sm font-semibold" }, "❚❚ Pause")
                  : mode === "paused"
                  ? J("button", { onClick: () => setMode("playing"), style: ctl(true, false), className: "rounded-full px-4 py-2 min-h-[44px] text-sm font-semibold" }, "▶ Resume")
                  : mode === "done"
                  ? J("button", { onClick: play, disabled: n === 0, style: ctl(true, n === 0), className: "rounded-full px-4 py-2 min-h-[44px] text-sm font-semibold" }, "↺ Replay")
                  : J("button", { onClick: play, disabled: n === 0, style: ctl(true, n === 0), className: "rounded-full px-4 py-2 min-h-[44px] text-sm font-semibold" }, "▶ Play"),
                animating &&
                  J("button", { onClick: play, style: ctl(false, false), className: "rounded-full px-4 py-2 min-h-[44px] text-sm font-semibold" }, "↺ Restart"),
                animating &&
                  J("button", { onClick: skip, style: ctl(false, false), className: "rounded-full px-4 py-2 min-h-[44px] text-sm font-semibold" }, "Skip to end")
              ),
              // Result chips (counts are for the selected window)
              J(
                "div",
                { className: "flex flex-wrap items-center justify-center gap-2 mt-2" },
                Object.keys(RESULT_META).map((k) =>
                  J(
                    "button",
                    {
                      key: k,
                      onClick: () => setOn((r) => ({ ...r, [k]: !r[k] })),
                      "aria-pressed": on[k],
                      style: { border: `1px solid ${on[k] ? RESULT_META[k].color : C.line}`, opacity: on[k] ? 1 : 0.4, fontFamily: "Inter", color: C.chalk },
                      className: "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs",
                    },
                    J("span", { style: { background: RESULT_META[k].color }, className: "w-2.5 h-2.5 rounded-full inline-block" }),
                    RESULT_META[k].label,
                    J("span", { style: { fontFamily: "IBM Plex Mono", color: C.chalkDim } }, counts[k])
                  )
                )
              )
            ))
    );
  };
}
