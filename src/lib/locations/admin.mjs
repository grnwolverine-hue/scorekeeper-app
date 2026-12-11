// DiamondHQ admin page: edit the shared locations list and approve typed-in parks.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, getDocs, collection } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import * as L from "./loc-logic.mjs";
import SEED_PLACES from "./seed-places.json";
import SEED_PROVINCES from "./seed-provinces.json";
import ADDITIONS from "./additions-dec11.json";

const ADMIN_EMAIL = "greenwolverine@hotmail.ca";
const app = initializeApp({
  apiKey: "AIzaSyCYOe0cu4qaY9DNCMScyGyu31DpgwpIwPY",
  authDomain: "diamond-athletics.firebaseapp.com",
  projectId: "diamond-athletics",
  storageBucket: "diamond-athletics.firebasestorage.app",
  messagingSenderId: "509403864718",
  appId: "1:509403864718:web:da037c53aa4b7f51af33df",
});
const auth = getAuth(app);
const db = getFirestore(app);
const CFG = doc(db, "config", "locations");

const st = { user: null, places: null, provinces: {}, exists: false, requests: [], tab: "pending", q: "", armed: null, open: new Set(), msg: null };
const $app = document.getElementById("app");

// ---------------------------------------------------------------- helpers
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const provOptions = (sel) => `<option value="">Province</option>` + L.PROVINCES.map((p) => `<option value="${p.code}"${p.code === sel ? " selected" : ""}>${p.name}</option>`).join("");
const BTN = "rounded-xl px-4 font-semibold text-base";
const INP = "w-full rounded-xl px-3.5 py-3 text-base outline-none bg-[#15171B] border border-[#2A2D34] text-[#F2F3F5] placeholder:text-[#8A909C]";

function flash(text, bad) {
  st.msg = { text, bad };
  render();
  clearTimeout(flash.t);
  flash.t = setTimeout(() => { st.msg = null; render(); }, bad ? 6000 : 2500);
}

async function loadAll() {
  const snap = await getDoc(CFG);
  st.exists = snap.exists();
  const data = snap.exists() ? snap.data() : {};
  st.places = L.sortCities(data.places || {});
  st.provinces = data.provinces || {};
  const rq = await getDocs(collection(db, "locationRequests"));
  st.requests = rq.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// Read the newest list, apply a change, save it. Keeps two open tabs from overwriting each other.
async function saveList(change, okText) {
  try {
    const snap = await getDoc(CFG);
    const cur = snap.exists() ? snap.data() : { places: {}, provinces: {} };
    const next = change({ places: cur.places || {}, provinces: cur.provinces || {} }, snap.exists());
    await setDoc(CFG, { places: L.sortCities(next.places), provinces: next.provinces, updatedAt: Date.now(), updatedBy: st.user.email }, { merge: false });
    st.places = L.sortCities(next.places);
    st.provinces = next.provinces;
    st.exists = true;
    flash(okText || "Saved");
  } catch (e) {
    console.error(e);
    flash(`Couldn't save: ${e.code || e.message}. Are the new Firestore rules published?`, true);
  }
}

// ---------------------------------------------------------------- actions
const actions = {
  async seed() {
    await saveList(() => ({ places: SEED_PLACES, provinces: SEED_PROVINCES }), "Starting list loaded");
  },
  // Adds the parks checked on Dec 11 that aren't on the list yet. With no shared list yet,
  // it starts from the built-in list so nothing is lost.
  async addNew() {
    let n = 0;
    await saveList(({ places, provinces }, exists) => {
      const base = exists ? { places, provinces } : { places: SEED_PLACES, provinces: SEED_PROVINCES };
      const r = L.mergeAdditions(base.places, base.provinces, ADDITIONS);
      n = r.added.length;
      return { places: r.places, provinces: r.provinces };
    }, "New parks added");
    if (n) { st.tab = "list"; render(); }
  },
  tab(name) { st.tab = name; render(); },
  toggle(city) {
    const wasOpen = st.open.has(city);
    st.open.clear();
    if (!wasOpen) st.open.add(city);
    render();
    if (!wasOpen) {
      const el = [...document.querySelectorAll('[data-act="toggle"]')].find((b) => b.dataset.city === city);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  },
  async addCity(form) {
    const f = Object.fromEntries(new FormData(form));
    if (!f.province) return flash("Pick the province.", true);
    await saveList(({ places, provinces }) => {
      const r = L.addPlace(places, { city: f.city, ballpark: f.park, fields: f.fields });
      if (!provinces[r.city]) provinces = { ...provinces, [r.city]: f.province };
      st.open.clear(); st.open.add(r.city);
      return { places: r.places, provinces };
    }, "Added");
  },
  async addPark(form) {
    const f = Object.fromEntries(new FormData(form));
    await saveList(({ places, provinces }) => ({ places: L.addPlace(places, { city: f.city, ballpark: f.park, fields: f.fields }).places, provinces }), "Park added");
  },
  async saveFields(form) {
    const f = Object.fromEntries(new FormData(form));
    await saveList(({ places, provinces }) => {
      let p = places;
      let park = f.park;
      if (L.normName(f.newName) && L.normName(f.newName) !== f.park) {
        const r = L.renamePark(p, f.city, f.park, f.newName);
        p = r.places; park = r.ballpark;
      }
      return { places: L.setFields(p, f.city, park, f.fields), provinces };
    }, "Park saved");
  },
  async saveCity(form) {
    const f = Object.fromEntries(new FormData(form));
    await saveList(({ places, provinces }) => {
      let r = { places, provinces, city: f.city };
      if (L.normName(f.newName) && L.normName(f.newName) !== f.city) r = L.renameCity(places, provinces, f.city, f.newName);
      const prov = { ...r.provinces };
      if (f.province) prov[r.city] = f.province; else delete prov[r.city];
      st.open.clear(); st.open.add(r.city);
      return { places: r.places, provinces: prov };
    }, "City saved");
  },
  async del(kind, city, park) {
    const key = `${kind}|${city}|${park || ""}`;
    if (st.armed !== key) { st.armed = key; render(); return; }
    st.armed = null;
    await saveList(({ places, provinces }) => kind === "city" ? L.deleteCity(places, provinces, city) : { places: L.deletePark(places, city, park), provinces }, "Deleted");
  },
  async resolve(form, mode) {
    const f = Object.fromEntries(new FormData(form));
    const reqDoc = st.requests.find((r) => r.id === f.uid);
    const item = reqDoc && (reqDoc.items || []).find((i) => i.id === f.itemId);
    if (!item) return flash("That request is gone — reload the page.", true);
    try {
      let resolvedAs = null;
      if (mode !== "reject") {
        let city, park, fields = f.fields;
        if (mode === "merge") {
          if (!f.target) return flash("Pick the park to merge into.", true);
          [city, park] = f.target.split("|||");
        } else {
          city = f.city; park = f.park;
          if (!f.province && !L.findCity(st.places, city)) return flash("Pick the province.", true);
        }
        let used;
        await saveList(({ places, provinces }) => {
          const r = L.addPlace(places, { city, ballpark: park, fields });
          used = r;
          const prov = { ...provinces };
          if (!prov[r.city] && f.province) prov[r.city] = f.province;
          return { places: r.places, provinces: prov };
        }, "Approved");
        if (!used) return;
        resolvedAs = { city: used.city, ballpark: used.ballpark };
        // Fix the league / team / tournament that typed it, when the name changed.
        if (item.refPath && (used.city !== item.city || used.ballpark !== item.ballpark)) {
          try {
            await setDoc(doc(db, ...item.refPath.split("/")), { homeCity: used.city, homeBallpark: used.ballpark }, { merge: true });
          } catch (e) {
            console.error(e);
            flash(`Approved, but couldn't update ${item.refPath} (${e.code || e.message}). Its manager can re-pick the park.`, true);
          }
        }
      }
      const items = L.resolveItem(reqDoc.items, item.id, mode === "reject" ? "rejected" : "approved", resolvedAs);
      await setDoc(doc(db, "locationRequests", reqDoc.id), { items, updatedAt: Date.now() }, { merge: true });
      reqDoc.items = items;
      if (mode === "reject") flash("Rejected");
      render();
    } catch (e) {
      console.error(e);
      flash(`Couldn't finish: ${e.code || e.message}`, true);
    }
  },
  async reload() { await loadAll(); flash("Reloaded"); },
  async signIn(form) {
    const f = Object.fromEntries(new FormData(form));
    try { await signInWithEmailAndPassword(auth, f.email.trim(), f.password); }
    catch (e) { flash(`Sign-in failed: ${e.code || e.message}`, true); }
  },
  signOut() { signOut(auth); },
};

// ---------------------------------------------------------------- views
function viewPending() {
  const items = L.pendingItems(st.requests);
  if (!items.length) return `<p class="text-[#A9AFBA] text-base py-6 text-center">Nothing waiting. New parks people type in show up here.</p>`;
  const parkOpts = Object.keys(st.places).flatMap((c) => Object.keys(st.places[c]).map((p) => `<option value="${esc(c)}|||${esc(p)}">${esc(c)} — ${esc(p)}</option>`)).join("");
  return items.map((it) => {
    const knownCity = L.findCity(st.places, it.city);
    const knownPark = L.findPark(st.places, it.city, it.ballpark);
    const note = knownPark ? `Already on the list as <b>${esc(knownCity)} — ${esc(knownPark)}</b>; approving adds any new field numbers.` : knownCity ? `City is on the list; the park is new.` : `New city.`;
    return `<form class="rounded-2xl bg-[#15171B] border border-[#2A2D34] p-4 flex flex-col gap-2" data-form="resolve">
      <input type="hidden" name="uid" value="${esc(it.uid)}"><input type="hidden" name="itemId" value="${esc(it.id)}">
      <div class="text-[#F2F3F5] text-lg font-semibold">${esc(it.city)}${it.province ? `, ${esc(it.province)}` : ""} — ${esc(it.ballpark)}</div>
      <div class="text-[#A9AFBA] text-sm">Fields ${esc((it.fields || []).join(", ") || "—")} · ${esc(it.email || it.uid)} · ${esc(it.source || "")}${it.refPath ? ` · ${esc(it.refPath)}` : ""} · ${new Date(it.createdAt || 0).toLocaleDateString("en-CA")}</div>
      <div class="text-[#C9CED6] text-sm">${note}</div>
      <div class="grid grid-cols-2 gap-2">
        <input name="city" class="${INP}" value="${esc(knownCity || it.city)}" aria-label="City">
        <select name="province" class="${INP}">${provOptions(st.provinces[knownCity] || it.province)}</select>
      </div>
      <input name="park" class="${INP}" value="${esc(knownPark || it.ballpark)}" aria-label="Ball park">
      <input name="fields" class="${INP}" value="${esc((it.fields || []).join(", "))}" aria-label="Field numbers">
      <button type="button" data-act="approve" class="${BTN} min-h-[56px] bg-[#E3B93C] text-[#141210]">Approve as typed above</button>
      <div class="flex gap-2">
        <select name="target" class="${INP} flex-1"><option value="">Or merge into an existing park…</option>${parkOpts}</select>
        <button type="button" data-act="merge" class="${BTN} min-h-[52px] bg-[#1E2026] text-[#E3B93C] border border-[#2A2D34]">Merge</button>
      </div>
      <button type="button" data-act="reject" class="${BTN} min-h-[48px] text-[#FF7B7B] text-left">Reject</button>
    </form>`;
  }).join("");
}

function viewList() {
  const q = st.q.toLowerCase();
  const cities = Object.keys(st.places).filter((c) => !q || c.toLowerCase().includes(q) || Object.keys(st.places[c]).some((p) => p.toLowerCase().includes(q)));
  const parkCount = Object.values(st.places).reduce((a, c) => a + Object.keys(c).length, 0);
  const addCity = `<details class="rounded-2xl bg-[#15171B] border border-[#2A2D34] p-4"><summary class="text-[#E3B93C] font-semibold text-base cursor-pointer">+ Add a city</summary>
    <form data-form="addCity" class="flex flex-col gap-2 mt-3">
      <div class="grid grid-cols-2 gap-2"><input name="city" class="${INP}" placeholder="City" required><select name="province" class="${INP}">${provOptions("")}</select></div>
      <input name="park" class="${INP}" placeholder="First ball park" required>
      <input name="fields" class="${INP}" placeholder="Field numbers, e.g. 1, 2, 3">
      <button class="${BTN} min-h-[56px] bg-[#E3B93C] text-[#141210]">Add city</button></form></details>`;
  const rows = cities.map((c) => {
    const open = st.open.has(c) || (q && cities.length <= 3);
    const parks = Object.keys(st.places[c]);
    const head = `<button type="button" data-act="toggle" data-city="${esc(c)}" class="w-full flex justify-between items-center min-h-[56px] text-left">
      <span class="text-[#F2F3F5] text-lg font-semibold">${esc(c)} <span class="text-[#8A909C] text-sm font-normal">${esc(st.provinces[c] || "no province")} · ${parks.length} park${parks.length === 1 ? "" : "s"}</span></span>
      <span class="text-[#8A909C]">${open ? "▲" : "▼"}</span></button>`;
    if (!open) return `<div class="rounded-2xl bg-[#15171B] border border-[#2A2D34] px-4">${head}</div>`;
    const cityArmed = st.armed === `city|${c}|`;
    const parkRows = parks.map((p) => {
      const armed = st.armed === `park|${c}|${p}`;
      return `<form data-form="saveFields" class="flex flex-col gap-2 py-3 border-t border-[#2A2D34]">
        <input type="hidden" name="city" value="${esc(c)}"><input type="hidden" name="park" value="${esc(p)}">
        <input name="newName" class="${INP} font-semibold" value="${esc(p)}" aria-label="Ball park name">
        <div class="flex gap-2"><input name="fields" class="${INP} flex-1" value="${esc(st.places[c][p].join(", "))}" aria-label="Field numbers">
          <button class="${BTN} min-h-[52px] bg-[#1E2026] text-[#E3B93C] border border-[#2A2D34]">Save</button></div>
        <button type="button" data-act="delPark" data-city="${esc(c)}" data-park="${esc(p)}" class="text-left text-sm py-1 ${armed ? "text-[#FF7B7B] font-semibold" : "text-[#8A909C]"}">${armed ? "Tap again to delete this park" : "Delete park"}</button>
      </form>`;
    }).join("");
    return `<div class="rounded-2xl bg-[#15171B] border border-[#2A2D34] px-4 pb-4">${head}
      <form data-form="saveCity" class="flex flex-col gap-2 pb-3"><input type="hidden" name="city" value="${esc(c)}">
        <div class="grid grid-cols-2 gap-2"><input name="newName" class="${INP}" value="${esc(c)}" aria-label="City name"><select name="province" class="${INP}">${provOptions(st.provinces[c])}</select></div>
        <div class="flex gap-2"><button class="${BTN} min-h-[48px] bg-[#1E2026] text-[#E3B93C] border border-[#2A2D34] flex-1">Save city</button>
        <button type="button" data-act="delCity" data-city="${esc(c)}" class="${BTN} min-h-[48px] ${cityArmed ? "bg-[#FF7B7B] text-[#141210]" : "text-[#8A909C]"}">${cityArmed ? "Tap again: delete city + all parks" : "Delete city"}</button></div>
      </form>${parkRows}
      <form data-form="addPark" class="flex flex-col gap-2 pt-3 border-t border-[#2A2D34]"><input type="hidden" name="city" value="${esc(c)}">
        <input name="park" class="${INP}" placeholder="New ball park in ${esc(c)}" required>
        <div class="flex gap-2"><input name="fields" class="${INP} flex-1" placeholder="Fields, e.g. 1, 2"><button class="${BTN} min-h-[52px] bg-[#E3B93C] text-[#141210]">Add park</button></div>
      </form></div>`;
  }).join("");
  return `<div class="text-[#A9AFBA] text-sm">${Object.keys(st.places).length} cities · ${parkCount} parks. Changes reach the apps the next time someone opens them.</div>
    <input id="q" class="${INP}" placeholder="Search a city or park" value="${esc(st.q)}">${addCity}${rows || `<p class="text-[#A9AFBA] py-4">No matches.</p>`}`;
}

function render() {
  const msg = st.msg ? `<div class="fixed bottom-4 left-4 right-4 z-50 rounded-xl px-4 py-3 text-base font-semibold ${st.msg.bad ? "bg-[#FF7B7B] text-[#141210]" : "bg-[#E3B93C] text-[#141210]"}">${esc(st.msg.text)}</div>` : "";
  if (!st.user) {
    $app.innerHTML = `<form data-form="signIn" class="flex flex-col gap-3 mt-8"><p class="text-[#A9AFBA]">Sign in with your DiamondHQ account.</p>
      <input name="email" type="email" class="${INP}" placeholder="Email" autocomplete="username" required>
      <input name="password" type="password" class="${INP}" placeholder="Password" autocomplete="current-password" required>
      <button class="${BTN} min-h-[56px] bg-[#E3B93C] text-[#141210]">Sign in</button></form>${msg}`;
    return;
  }
  if ((st.user.email || "").toLowerCase() !== ADMIN_EMAIL) {
    $app.innerHTML = `<p class="text-[#F2F3F5] text-lg mt-8">This page is only for the DiamondHQ owner.</p><button data-act="signOut" class="${BTN} min-h-[52px] mt-4 text-[#E3B93C]">Sign out</button>`;
    return;
  }
  if (!st.places) { $app.innerHTML = `<p class="text-[#A9AFBA] mt-8">Loading…</p>${msg}`; return; }
  const pending = L.pendingItems(st.requests).length;
  const seed = !st.exists ? `<div class="rounded-2xl border border-[#E3B93C] p-4 flex flex-col gap-2"><div class="text-[#F2F3F5] font-semibold">The shared list isn't set up yet.</div>
    <div class="text-[#A9AFBA] text-sm">The apps are still using the list built into them (38 cities). Load that list here to start editing it.</div>
    <button data-act="seed" class="${BTN} min-h-[56px] bg-[#E3B93C] text-[#141210]">Load the starting list</button></div>` : "";
  const extra = L.missingAdditions(st.exists ? st.places : SEED_PLACES, ADDITIONS);
  const byCity = {};
  for (const it of extra) byCity[it.city] = (byCity[it.city] || 0) + 1;
  const adds = extra.length ? `<div class="rounded-2xl border border-[#2A2D34] bg-[#15171B] p-4 flex flex-col gap-2 mt-3"><div class="text-[#F2F3F5] font-semibold">${extra.length} new park${extra.length === 1 ? "" : "s"} ready to add</div>
    <div class="text-[#A9AFBA] text-sm">Adult fields checked on city and town sites (Dec 11). ${esc(Object.entries(byCity).map(([c, k]) => `${c} ${k}`).join(", "))}.${!st.exists ? " This also loads the starting list." : ""}</div>
    <details class="text-sm text-[#C9CED6]"><summary class="underline cursor-pointer">See the list</summary><ul class="mt-2 flex flex-col gap-1">${extra.map((it) => `<li>${esc(it.city)}${it.newCity ? ` (new, ${esc(it.province || "")})` : ""}: ${esc(it.ballpark)}, fields ${esc(it.fields.join(", "))}</li>`).join("")}</ul></details>
    <button data-act="addNew" class="${BTN} min-h-[56px] bg-[#E3B93C] text-[#141210]">Add ${extra.length} new park${extra.length === 1 ? "" : "s"}</button></div>` : "";
  const tab = (k, label) => `<button data-act="tab" data-tab="${k}" class="flex-1 min-h-[52px] rounded-xl text-base font-semibold ${st.tab === k ? "bg-[#E3B93C] text-[#141210]" : "bg-[#15171B] text-[#C9CED6] border border-[#2A2D34]"}">${label}</button>`;
  $app.innerHTML = `<div class="flex justify-between items-center text-sm text-[#8A909C] mb-3"><span>${esc(st.user.email)}</span>
      <span class="flex gap-3"><button data-act="reload" class="underline">Reload</button><button data-act="signOut" class="underline">Sign out</button></span></div>
    ${seed}${adds}<div class="flex gap-2 my-3">${tab("pending", `Waiting${pending ? ` (${pending})` : ""}`)}${tab("list", "Cities & parks")}</div>
    <div class="flex flex-col gap-3">${st.tab === "pending" ? viewPending() : viewList()}</div>${msg}`;
  const q = document.getElementById("q");
  if (q && st.focusQ) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}

// ---------------------------------------------------------------- events
$app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act;
  if (a === "approve" || a === "merge" || a === "reject") return actions.resolve(b.closest("form"), a);
  if (a === "tab") return actions.tab(b.dataset.tab);
  if (a === "toggle") return actions.toggle(b.dataset.city);
  if (a === "delCity") return actions.del("city", b.dataset.city);
  if (a === "delPark") return actions.del("park", b.dataset.city, b.dataset.park);
  if (actions[a]) actions[a]();
});
$app.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = e.target.dataset.form;
  if (actions[name]) actions[name](e.target);
});
$app.addEventListener("input", (e) => {
  if (e.target.id === "q") { st.q = e.target.value; st.focusQ = true; render(); st.focusQ = false; }
});

onAuthStateChanged(auth, async (user) => {
  st.user = user;
  st.places = null;
  render();
  if (user && (user.email || "").toLowerCase() === ADMIN_EMAIL) {
    try { await loadAll(); } catch (e) { console.error(e); st.places = st.places || {}; flash(`Couldn't load: ${e.code || e.message}. Publish the new Firestore rules first.`, true); }
    render();
  }
});

export const __test = { st, actions, render };
