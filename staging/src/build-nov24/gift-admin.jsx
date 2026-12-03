import React, { useState, useEffect, useCallback } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { getFunctions, httpsCallable } from "firebase/functions";

// Private owner tool: issue $2 Basepath gift codes and copy a ready-to-send message.
// Server enforces who may use it (functions: createGiftCode / listGiftCodes /
// deactivateGiftCode). This page only makes it convenient.
const firebaseConfig = {
  apiKey: "AIzaSyCYOe0cu4qaY9DNCMScyGyu31DpgwpIwPY",
  authDomain: "diamond-athletics.firebaseapp.com",
  projectId: "diamond-athletics",
  storageBucket: "diamond-athletics.firebasestorage.app",
  messagingSenderId: "509403864718",
  appId: "1:509403864718:web:da037c53aa4b7f51af33df",
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const functions = getFunctions(app);
const callCreate = httpsCallable(functions, "createGiftCode");
const callList = httpsCallable(functions, "listGiftCodes");
const callDeactivate = httpsCallable(functions, "deactivateGiftCode");

const DISPLAY_FONT = "'Barlow Condensed', sans-serif";
const ACCENT = "#E3B93C";
const INK = "#141210";
const CARD = { background: "#15171B", border: "1px solid #2A2D34" };
const FIELD = { background: "#1B1E23", border: "1px solid #2A2D34", color: "#F2F3F5", fontFamily: "Inter" };
const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@500;600&display=swap');`;
const DEFAULT_LINK = "https://grnwolverine-hue.github.io/scorekeeper-app/staging/basepath.html";

function fmtDate(ms) {
  return new Date(ms).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
}
function firstName(n) {
  return (n || "").trim().split(/\s+/)[0] || "there";
}

// Pure: builds the text/email copy. Exported for tests.
export function buildMessages({ recipient, code, uses, expiresAt, link }) {
  const name = firstName(recipient);
  const exp = fmtDate(expiresAt);
  const team = uses > 1;
  const who = team ? `This code works for up to ${uses} people, so share it with your team.` : "This code is just for you and works once.";
  const text =
    `Hi ${name}, thanks for supporting Diamond HQ! Here's your Basepath code: ${code}\n\n` +
    `Open ${link}, create your account, and tap "Have a code?" before you check out. It makes a full year of Basepath (normally $20) just $2. ` +
    `${who} Use it by ${exp}.\n\n` +
    `Heads up: next year it renews at the regular $20. You'll get an email first and can cancel any time.`;
  const subject = "Your Basepath code from Diamond HQ";
  const email =
    `Hi ${name},\n\nThank you for supporting Diamond HQ. Here's your Basepath access code:\n\n    ${code}\n\n` +
    `How to use it:\n1. Open ${link}\n2. Create your account\n3. Tap "Have a code?" on the Player Core screen and enter the code\n4. Check out. A full year of Basepath, normally $20, is just $2\n\n` +
    `${who} The code expires on ${exp}.\n\n` +
    `About renewal: after the first year, Basepath renews at the regular $20 per year. Stripe emails you before each renewal, and you can cancel any time from the "Manage or cancel your plan" link in the app.\n\n` +
    `Thanks again,\nJamie\nDiamond HQ`;
  return { text, subject, email };
}

function Btn({ children, onClick, disabled, kind = "primary", style }) {
  const primary = kind === "primary";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        background: primary ? ACCENT : "#1B1E23",
        border: `1px solid ${primary ? ACCENT : "#2A2D34"}`,
        color: primary ? INK : "#C9CED6",
        fontFamily: primary ? DISPLAY_FONT : "Inter",
        fontWeight: 700,
        letterSpacing: primary ? "0.06em" : 0,
        opacity: disabled ? 0.5 : 1,
        ...style,
      }}
      className={`w-full rounded-2xl min-h-[56px] px-4 ${primary ? "text-xl uppercase" : "text-base"}`}
    >
      {children}
    </button>
  );
}

function Seg({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            style={{
              background: active ? ACCENT : "#1B1E23",
              border: `1px solid ${active ? ACCENT : "#2A2D34"}`,
              color: active ? INK : "#C9CED6",
              fontFamily: "Inter",
            }}
            className="rounded-2xl px-4 min-h-[52px] text-base font-semibold"
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const Label = ({ children }) => (
  <div style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-sm mb-2 mt-1">{children}</div>
);

function CopyBtn({ getText, label }) {
  const [done, setDone] = useState(false);
  async function copy() {
    const t = getText();
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(ta);
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  }
  return <Btn onClick={copy}>{done ? "Copied ✓" : label}</Btn>;
}

function Login() {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setErr(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pw);
    } catch (e) {
      setErr("Couldn't sign in. Check your email and password.");
    }
    setBusy(false);
  }
  return (
    <div className="flex flex-col gap-3">
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" type="email" aria-label="Email" style={FIELD} className="w-full rounded-2xl px-4 min-h-[56px] text-base outline-none" />
      <input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" type="password" aria-label="Password" style={FIELD} className="w-full rounded-2xl px-4 min-h-[56px] text-base outline-none" />
      {err && <div style={{ color: "#FF7B7B", fontFamily: "Inter" }} className="text-sm">{err}</div>}
      <Btn onClick={go} disabled={busy || !email || !pw}>{busy ? "Signing in…" : "Sign in"}</Btn>
    </div>
  );
}

export default function GiftApp() {
  const [user, setUser] = useState(undefined);
  const [recipient, setRecipient] = useState("");
  const [kind, setKind] = useState("single");
  const [teamUses, setTeamUses] = useState(10);
  const [days, setDays] = useState(30);
  const [link, setLink] = useState(() => {
    try { return localStorage.getItem("giftLink") || DEFAULT_LINK; } catch { return DEFAULT_LINK; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [denied, setDenied] = useState(null);
  const [result, setResult] = useState(null);
  const [tab, setTab] = useState("text");
  const [codes, setCodes] = useState([]);
  const [confirmId, setConfirmId] = useState(null);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);

  const refresh = useCallback(async () => {
    try {
      const r = await callList();
      setCodes(r.data.codes || []);
      setDenied(null);
    } catch (e) {
      if (e?.code === "functions/permission-denied" || /not set up/.test(e?.message || "")) setDenied(e.message);
      else setError(e?.message || "Couldn't load codes.");
    }
  }, []);
  useEffect(() => {
    if (user) refresh();
  }, [user, refresh]);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const uses = kind === "single" ? 1 : teamUses;
      const r = await callCreate({ recipient: recipient.trim(), uses, expiresDays: days });
      try { localStorage.setItem("giftLink", link); } catch {}
      setResult(r.data);
      setTab("text");
      setRecipient("");
      refresh();
    } catch (e) {
      setError(e?.message || "Something went wrong.");
    }
    setBusy(false);
  }
  async function deactivate(id) {
    try {
      await callDeactivate({ id });
      setConfirmId(null);
      refresh();
    } catch (e) {
      setError(e?.message || "Couldn't turn the code off.");
    }
  }

  const msgs = result ? buildMessages({ recipient: result.recipient, code: result.code, uses: result.maxRedemptions, expiresAt: result.expiresAt, link }) : null;

  return (
    <div style={{ background: "#0A0A0A", minHeight: "100vh" }} className="flex justify-center px-5 pt-8 pb-16">
      <style>{FONT_IMPORT}</style>
      <div className="w-full max-w-md flex flex-col gap-4">
        <div style={{ color: "#F2F3F5", fontFamily: DISPLAY_FONT, fontWeight: 700, letterSpacing: "0.06em" }} className="text-3xl uppercase">
          Gift codes
        </div>
        <div style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-base -mt-2">
          Basepath Player Core for $2 for the first year. Then it renews at $20.
        </div>

        {user === undefined && <div style={{ color: "#A9AFBA", fontFamily: "Inter" }}>Loading…</div>}
        {user === null && (
          <div style={CARD} className="rounded-2xl p-4">
            <Login />
          </div>
        )}

        {user && denied && (
          <div style={CARD} className="rounded-2xl p-4 flex flex-col gap-3">
            <div style={{ color: "#FF7B7B", fontFamily: "Inter" }} className="text-base">{denied}</div>
            <div style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-sm">
              Sign in with your owner account, or add this email to the giftAdmins list in Firestore: config, appSettings.
            </div>
            <Btn kind="secondary" onClick={() => signOut(auth)}>Sign out</Btn>
          </div>
        )}

        {user && !denied && (
          <>
            <div style={CARD} className="rounded-2xl p-4 flex flex-col gap-2">
              <Label>Who is it for?</Label>
              <input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Name" aria-label="Recipient name" style={FIELD} className="w-full rounded-2xl px-4 min-h-[56px] text-base outline-none" />

              <Label>Who can use it?</Label>
              <Seg value={kind} onChange={setKind} options={[{ value: "single", label: "One person (1 use)" }, { value: "team", label: "A team" }]} />
              {kind === "team" && (
                <>
                  <Label>How many people?</Label>
                  <Seg value={teamUses} onChange={setTeamUses} options={[5, 10, 15, 25].map((n) => ({ value: n, label: String(n) }))} />
                </>
              )}

              <Label>Expires after</Label>
              <Seg value={days} onChange={setDays} options={[{ value: 7, label: "7 days" }, { value: 14, label: "14 days" }, { value: 30, label: "30 days" }, { value: 90, label: "90 days" }]} />

              <Label>Link to include in the message</Label>
              <input value={link} onChange={(e) => setLink(e.target.value)} aria-label="Link" style={FIELD} className="w-full rounded-2xl px-4 min-h-[56px] text-sm outline-none" />

              {error && <div style={{ color: "#FF7B7B", fontFamily: "Inter" }} className="text-sm">{error}</div>}
              <div className="mt-2">
                <Btn onClick={generate} disabled={busy || !recipient.trim() || !link.trim()}>{busy ? "Creating…" : "Create code"}</Btn>
              </div>
            </div>

            {result && msgs && (
              <div style={{ ...CARD, border: `1px solid ${ACCENT}` }} className="rounded-2xl p-4 flex flex-col gap-3">
                <div style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-sm">
                  Code for {result.recipient}: {result.maxRedemptions === 1 ? "1 use" : `${result.maxRedemptions} uses`}, expires {fmtDate(result.expiresAt)}
                </div>
                <div data-testid="code" style={{ color: ACCENT, fontFamily: "IBM Plex Mono, monospace", letterSpacing: "0.1em" }} className="text-3xl text-center break-all">
                  {result.code}
                </div>
                <Seg value={tab} onChange={setTab} options={[{ value: "text", label: "Text message" }, { value: "email", label: "Email" }]} />
                {tab === "email" && (
                  <div style={{ color: "#C9CED6", fontFamily: "Inter" }} className="text-sm">Subject: {msgs.subject}</div>
                )}
                <pre
                  style={{ ...FIELD, whiteSpace: "pre-wrap", wordBreak: "break-word" }}
                  className="rounded-2xl p-4 text-[15px] leading-snug m-0"
                >
                  {tab === "text" ? msgs.text : msgs.email}
                </pre>
                <CopyBtn key={tab} label={tab === "text" ? "Copy message" : "Copy email"} getText={() => (tab === "text" ? msgs.text : msgs.email)} />
                {tab === "email" && <CopyBtn label="Copy subject" getText={() => msgs.subject} />}
                <CopyBtn label="Copy code only" getText={() => result.code} />
              </div>
            )}

            <div style={CARD} className="rounded-2xl p-4 flex flex-col gap-3">
              <div style={{ color: ACCENT, fontFamily: "Inter", letterSpacing: "0.16em" }} className="text-xs font-semibold uppercase">
                Codes you've made
              </div>
              {codes.length === 0 && <div style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-base">None yet.</div>}
              {codes.map((c) => {
                const expired = c.expiresAt && c.expiresAt < Date.now();
                const used = c.maxRedemptions && c.timesRedeemed >= c.maxRedemptions;
                const status = !c.active ? "Turned off" : used ? "Used" : expired ? "Expired" : "Unused";
                return (
                  <div key={c.id} style={{ borderTop: "1px solid #2A2D34" }} className="pt-3 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span style={{ color: "#F2F3F5", fontFamily: "IBM Plex Mono, monospace" }} className="text-base">{c.code}</span>
                      <span style={{ color: status === "Unused" ? "#3DAA5C" : "#A9AFBA", fontFamily: "Inter", fontWeight: 600 }} className="text-sm">{status}</span>
                    </div>
                    <div style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-sm">
                      {c.recipient || "No name"} · {c.timesRedeemed} of {c.maxRedemptions || "unlimited"} used{c.expiresAt ? ` · expires ${fmtDate(c.expiresAt)}` : ""}
                    </div>
                    {status === "Unused" && confirmId !== c.id && (
                      <button type="button" onClick={() => setConfirmId(c.id)} style={{ color: "#FF7B7B", fontFamily: "Inter" }} className="text-sm underline text-left py-2">
                        Turn this code off
                      </button>
                    )}
                    {confirmId === c.id && (
                      <div className="flex gap-2 mt-1">
                        <Btn kind="secondary" onClick={() => setConfirmId(null)}>Keep it</Btn>
                        <Btn kind="secondary" onClick={() => deactivate(c.id)} style={{ color: "#FF7B7B" }}>Turn off</Btn>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button type="button" onClick={() => signOut(auth)} style={{ color: "#A9AFBA", fontFamily: "Inter" }} className="text-base underline py-3">
              Sign out
            </button>
          </>
        )}
      </div>
    </div>
  );
}
