// Scorekeeper: the coach invites a roster player to Basepath by email (the coach sends, the player
// accepts — same direction as league and tournament invites).
//
// Two docs per invite, both written by the coach:
//   playerInvites/{email}/teams/{teamId}   <- the player lists this collection after signing up
//   teams/{teamId}/invites/{rosterPlayerId} <- the coach reads this to show status on the roster row
// The player's acceptance updates both (status only).

export const INVITE_DAYS = 30;
export const normEmail = (e) => String(e == null ? "" : e).trim().toLowerCase();
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(e));

const toMs = (t) => {
  if (!t) return null;
  if (typeof t.toMillis === "function") return t.toMillis();
  if (t instanceof Date) return t.getTime();
  if (typeof t.seconds === "number") return t.seconds * 1000;
  const n = Date.parse(t); return Number.isFinite(n) ? n : null;
};

// "none" | "pending" | "expired" | "accepted"
export function inviteState(inv, now = Date.now()) {
  if (!inv) return "none";
  if (inv.status === "accepted") return "accepted";
  const ms = toMs(inv.expiresAt);
  if (ms != null && ms < now) return "expired";
  return "pending";
}

export function buildInvite({ teamId, teamName, player, email, invitedBy, now = Date.now(), days = INVITE_DAYS }) {
  return {
    teamId, teamName: teamName || "", rosterPlayerId: player.id, playerName: player.name || "",
    email: normEmail(email), status: "pending", invitedBy: invitedBy || null,
    expiresAt: new Date(now + days * 86400000),
  };
}

export async function loadInvite({ fb, teamId, rosterPlayerId }) {
  const { db, doc, getDoc } = fb;
  const snap = await getDoc(doc(db, "teams", teamId, "invites", rosterPlayerId));
  return snap.exists() ? snap.data() : null;
}

export async function sendInvite({ fb, teamId, teamName, player, email, invitedBy, now = Date.now() }) {
  const { db, doc, getDoc, setDoc, deleteDoc, serverTimestamp } = fb;
  if (!teamId || !player || !player.id) throw new Error("Save the roster first, then invite the player.");
  if (!validEmail(email)) throw new Error("Enter a valid email address.");
  const inv = buildInvite({ teamId, teamName, player, email, invitedBy, now });
  // If this roster spot already has a pending invite to a different email, take that one back.
  const prev = await loadInvite({ fb, teamId, rosterPlayerId: player.id });
  if (prev && prev.status !== "accepted" && normEmail(prev.email) !== inv.email) {
    try { await deleteDoc(doc(db, "playerInvites", normEmail(prev.email), "teams", teamId)); } catch (e) { console.error("Removing the old invite failed:", e); }
  }
  const body = { ...inv, createdAt: serverTimestamp() };
  await setDoc(doc(db, "playerInvites", inv.email, "teams", teamId), body);
  await setDoc(doc(db, "teams", teamId, "invites", player.id), body);
  return inv;
}

export async function revokeInvite({ fb, teamId, rosterPlayerId, email }) {
  const { db, doc, deleteDoc } = fb;
  await deleteDoc(doc(db, "playerInvites", normEmail(email), "teams", teamId));
  await deleteDoc(doc(db, "teams", teamId, "invites", rosterPlayerId));
}

// Invite link (Dec 15): opens Basepath on the sign-up screen with the email filled in, then the Team tab
// where the invite is waiting. Works sent by email, text or Messenger.
export function inviteLink(base, email, teamName) {
  return `${base}?invite=${encodeURIComponent(normEmail(email))}${teamName ? `&team=${encodeURIComponent(teamName)}` : ""}`;
}

export function makeInvitePanel(deps) {
  return function InvitePanel({ teamId, teamName, player, invitedBy }) {
    const { useState, useEffect, C, J, fb, basepathUrl } = deps();
    const [inv, setInv] = useState(undefined); // undefined = loading
    const [open, setOpen] = useState(false);
    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [copied, setCopied] = useState(false);
    useEffect(() => {
      let dead = false;
      if (!teamId || !player || !player.id) { setInv(null); return undefined; }
      loadInvite({ fb, teamId, rosterPlayerId: player.id })
        .then((r) => { if (!dead) setInv(r); })
        .catch((e) => { console.error("Invite status load failed:", e); if (!dead) setInv(null); });
      return () => { dead = true; };
    }, [teamId, player && player.id]);
    if (!teamId || !player || !player.id || inv === undefined) return null;
    const state = inviteState(inv);
    const dim = { color: C.chalkDim, fontFamily: "Inter" };
    const link = { color: C.gold, fontFamily: "Inter" };
    async function send() {
      setBusy(true); setError(null);
      try {
        const sent = await sendInvite({ fb, teamId, teamName, player, email: email || (inv && inv.email) || "", invitedBy });
        setInv({ ...sent, expiresAt: sent.expiresAt }); setOpen(false); setEmail("");
        if (typeof navigator !== "undefined" && navigator.share) share(sent.email); // straight to the phone's share menu (text, Messenger, email)
      } catch (e) {
        console.error("Sending player invite failed:", e);
        setError(e && e.message ? e.message : "Couldn't send the invite — try again.");
      } finally { setBusy(false); }
    }
    async function revoke() {
      setBusy(true); setError(null);
      try { await revokeInvite({ fb, teamId, rosterPlayerId: player.id, email: inv.email }); setInv(null); }
      catch (e) { console.error("Revoking player invite failed:", e); setError("Couldn't take the invite back — try again."); }
      finally { setBusy(false); }
    }
    const inviteText = (to) => `Hi ${player.name || ""}, I've invited you to ${teamName || "our team"} on Basepath so you can see your stats and hits from our games. Tap this link and sign up with this email (${to}): ${inviteLink(basepathUrl(), to, teamName)}`;
    async function share(to) {
      try {
        if (navigator.share) {
          await navigator.share({ title: `Join ${teamName || "our team"} on Basepath`, text: inviteText(to) });
          return;
        }
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
      copyText(to);
    }
    const mailto = (to) => {
      const subject = `Join ${teamName || "our team"} on Basepath`;
      return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(inviteText(to) + "\n")}`;
    };
    async function copyText(to) {
      const text = inviteText(to);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else throw new Error("no clipboard api");
      } catch (e) {
        try {
          const ta = document.createElement("textarea");
          ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
          document.body.appendChild(ta); ta.select();
          const ok = document.execCommand("copy"); document.body.removeChild(ta);
          if (!ok) throw new Error("copy refused");
        } catch (e2) { console.error("Copying invite text failed:", e2); setError("Couldn't copy — select and copy this instead: " + text); return; }
      }
      setCopied(true); setTimeout(() => setCopied(false), 2500);
    }
    return J("div", { className: "mt-2", "data-testid": "invite-panel" },
      state === "accepted" && J("div", { style: { color: C.advance, fontFamily: "Inter" }, className: "text-xs", "data-testid": "invite-accepted" }, "✓ Joined Basepath — their stats and hits are linked"),
      state === "pending" && J("div", { className: "flex flex-wrap items-center gap-x-3 gap-y-1" },
        J("span", { style: dim, className: "text-xs", "data-testid": "invite-pending" }, `Invited ${inv.email} — waiting for them to sign up`),
        J("button", { onClick: () => share(inv.email), style: { ...link, fontWeight: 600 }, className: "text-xs underline", "data-testid": "invite-share" }, "Send link"),
        J("a", { href: mailto(inv.email), style: link, className: "text-xs underline" }, "Email them"),
        J("button", { onClick: () => copyText(inv.email), style: link, className: "text-xs underline", "data-testid": "invite-copy" }, copied ? "Copied ✓" : "Copy message"),
        J("button", { onClick: revoke, disabled: busy, style: link, className: "text-xs underline", "data-testid": "invite-revoke" }, "Take back")),
      state === "expired" && J("div", { className: "flex flex-wrap items-center gap-x-3 gap-y-1" },
        J("span", { style: dim, className: "text-xs", "data-testid": "invite-expired" }, `Invite to ${inv.email} expired`),
        J("button", { onClick: send, disabled: busy, style: link, className: "text-xs underline", "data-testid": "invite-resend" }, "Send again")),
      state === "none" && !open && J("button", { onClick: () => setOpen(true), style: link, className: "text-xs underline", "data-testid": "invite-open" }, "Invite to Basepath"),
      state === "none" && open && J("div", { className: "flex flex-col gap-2" },
        J("input", { value: email, onChange: (e) => { setEmail(e.target.value); setError(null); }, placeholder: "Player's email", type: "email", "data-testid": "invite-email",
          style: { background: C.surfaceAlt, color: C.chalk, fontFamily: "Inter", border: `1px solid ${C.line}` }, className: "w-full rounded-xl px-3 py-3 text-base outline-none" }),
        J("div", { className: "flex gap-2" },
          J("button", { onClick: send, disabled: busy || !email.trim(), "data-testid": "invite-send",
            style: { background: C.gold, color: C.ink, fontFamily: "Inter" }, className: "flex-1 rounded-xl py-3 text-sm font-semibold disabled:opacity-50" }, busy ? "Sending…" : "Send invite"),
          J("button", { onClick: () => { setOpen(false); setError(null); }, style: dim, className: "text-sm px-3" }, "Cancel"))),
      error && J("div", { style: { color: C.foul, fontFamily: "Inter" }, className: "text-xs mt-1", "data-testid": "invite-error" }, error));
  };
}
