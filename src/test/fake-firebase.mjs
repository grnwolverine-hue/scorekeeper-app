// In-memory stand-in for the Firebase modules, for test/league-invite-flow.cjs only.
// State: window.__DB (path -> data), window.__USER ({ uid, email } or null). Applies the league rules the
// invite flow depends on (staging/src/firestore.rules).
const W = window, DB = W.__DB, subs = new Set();
const deny = () => { const e = new Error("permission-denied"); e.code = "permission-denied"; throw e; };
const authObj = { get currentUser() { return W.__USER; } };
export const initializeApp = () => ({});
export const getAuth = () => authObj;
const fire = () => subs.forEach((f) => f(W.__USER));
export const onAuthStateChanged = (a, f) => { subs.add(f); setTimeout(() => f(W.__USER)); return () => subs.delete(f); };
export const signInWithEmailAndPassword = async (a, email) => { W.__USER = W.__ACCOUNTS[email]; if (!W.__USER) deny(); fire(); };
export const createUserWithEmailAndPassword = signInWithEmailAndPassword;
export const signOut = async () => { W.__USER = null; fire(); };
export const signInAnonymously = async () => {}; export const linkWithCredential = async () => {};
export const EmailAuthProvider = { credential: () => ({}) };
export const getFunctions = () => ({}); export const httpsCallable = () => async () => ({ data: {} });
export const getMessaging = () => ({}); export const getToken = async () => null; export const onMessage = () => () => {};
export const isSupported = async () => false;
export const getFirestore = () => ({});
let auto = 0;
export const doc = (a, ...p) => { const path = [a && a.path, ...p].filter(Boolean).join("/"); return { path: a && a.col ? `${a.path}/${p[0] || "auto" + ++auto}` : path, get id() { return this.path.split("/").pop(); } }; };
export const collection = (a, ...p) => ({ path: [a && a.path, ...p].filter(Boolean).join("/"), col: true });
export const query = (c, ...w) => ({ ...c, w: w.filter((x) => x && x.f) }); export const where = (f, op, v) => (op === "==" ? { f, v } : {});
const snap = (path) => ({ id: path.split("/").pop(), ref: { path }, exists: () => path in DB, data: () => (path in DB ? structuredClone(DB[path]) : undefined) });
export const getDoc = async (r) => { if (!W.__USER) deny(); return snap(r.path); };
const list = (c) => { const docs = Object.keys(DB).filter((k) => k.startsWith(c.path + "/") && k.split("/").length === c.path.split("/").length + 1 && (c.w || []).every((x) => DB[k][x.f] === x.v)).map(snap); return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) }; };
export const getDocs = async (c) => { if (!W.__USER) deny(); return list(c); };
export const onSnapshot = (r, f) => { let last; const tick = () => { const now = JSON.stringify(r.col ? list(r).docs.map((d) => [d.id, d.data()]) : DB[r.path] ?? null); if (now !== last) { last = now; f(r.col ? list(r) : snap(r.path)); } }; const id = setInterval(tick, 20); setTimeout(tick); return () => clearInterval(id); };
function allowed(path, had) {
  const u = W.__USER; if (!u) return false;
  const [, lg, sub, id] = path.split("/");
  if (!path.startsWith("leagues/") || !sub) return true;
  const mgr = `leagues/${lg}/managers/${u.uid}` in DB;
  if (sub === "invites") return mgr && !had;
  if (sub === "managers" && !had) return id === u.uid && `leagues/${lg}/invites/${u.email}` in DB;
  if (sub === "teams" && !had) return DB[`teams/${id}/members/${u.uid}`]?.role === "coach" && DB[`leagues/${lg}/teamRequests/${id}`]?.status === "approved";
  if (sub === "teamRequests" && had) return mgr;
  if (sub === "teamRequests" && !had) return DB[`teams/${id}/members/${u.uid}`]?.role === "coach";
  return true;
}
// a coach may write only their own side's lineup on a scheduled game
const ownSide = (path, v) => { const [, lg, sub] = path.split("/"), u = W.__USER, g = DB[path]; if (!path.startsWith("leagues/") || sub !== "schedule" || `leagues/${lg}/managers/${u.uid}` in DB) return true;
  return !!g && Object.keys(v).every((k) => (k === "homeLineup" || k === "awayLineup") && DB[`teams/${g[k === "homeLineup" ? "homeTeamId" : "awayTeamId"]}/members/${u.uid}`]?.role === "coach"); };
export const setDoc = async (r, v, o) => { const had = r.path in DB; if (W.__OFFLINE) throw new Error("offline"); if (!allowed(r.path, had) || !ownSide(r.path, v)) deny(); DB[r.path] = o && (o.merge || o.mergeFields) && had ? { ...DB[r.path], ...v } : { ...v }; };
export const addDoc = async (c, v) => { const r = doc(c); await setDoc(r, v); return r; };
export const deleteDoc = async (r) => { delete DB[r.path]; };
export const serverTimestamp = () => ({ seconds: 1 });
export const arrayUnion = (...a) => a; export const arrayRemove = () => [];
