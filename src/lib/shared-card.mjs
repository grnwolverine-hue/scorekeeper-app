// Shared player card link (Jamie, Dec 20). Share makes a copy of the card in sharedCards/{id}; anyone with the link
// (basepath.html?card=<id>) sees the real card and can tap to flip it. Only the owner can change or delete it.
// The player chooses which personal details go on the shared copy; all of them are off until they turn them on.

export const SHARED_CARDS = "sharedCards";
// One live card per player (Jamie, Dec 20): sharedCardOwners/{uid} = { cardId } says which card is theirs. The rule
// only lets a card be created with the id in its owner's marker, and the marker can only move once the old card is gone.
export const SHARED_CARD_OWNERS = "sharedCardOwners";
export const MAX_PHOTO_CHARS = 300000; // the app's 720 px photo is about 150 KB; the rule refuses anything bigger

// Personal details on the back of the card. Off by default on a shared card.
export const PERSONAL_FIELDS = Object.freeze([
  { key: "height", label: "Height" },
  { key: "weight", label: "Weight" },
  { key: "birthdate", label: "Birth year" },
  { key: "birthplace", label: "Hometown" },
  { key: "playsOutOf", label: "Plays out of" },
]);
export const DEFAULT_SHOW = Object.freeze(Object.fromEntries(PERSONAL_FIELDS.map((f) => [f.key, false])));

// Card fields that always go on the shared copy (what the front and the rest of the back show).
const CARD_FIELDS = ["name", "jerseyNumber", "position", "team", "photoUrl", "photoAdjust", "bats", "throws", "playingSince", "bio"];
export const MAX_SHARED_GAMES = 300;

const tallyOnly = (g) => (g && g.tally && typeof g.tally === "object" ? { tally: { ...g.tally } } : null);

export function normalizeShow(show) {
  const o = show && typeof show === "object" ? show : {};
  return Object.fromEntries(PERSONAL_FIELDS.map((f) => [f.key, o[f.key] === true]));
}

// The document written to sharedCards/{id}. Only whitelisted fields go in; games keep only their tallies.
export function buildSharedCard({ ownerUid, player = {}, rating = null, games = [], seasonGames = [], badges = [], brand = null, skin = null, show }) {
  const s = normalizeShow(show);
  const p = {};
  for (const k of CARD_FIELDS) if (player[k] !== undefined && player[k] !== null && player[k] !== "") p[k] = player[k];
  for (const f of PERSONAL_FIELDS) if (s[f.key] && player[f.key]) p[f.key] = f.key === "birthdate" ? String(player.birthdate).slice(0, 4) + "-01-01" : player[f.key];
  const r = rating && typeof rating === "object"
    ? Object.fromEntries(["level", "rating", "rank", "of", "pa", "avg"].filter((k) => rating[k] !== undefined).map((k) => [k, rating[k]]))
    : null;
  return {
    ownerUid,
    v: 1,
    player: p,
    rating: r,
    games: games.map(tallyOnly).filter(Boolean).slice(-MAX_SHARED_GAMES),
    seasonGames: seasonGames.map(tallyOnly).filter(Boolean).slice(-MAX_SHARED_GAMES),
    badges: badges.slice(0, 3).map(String),
    brand: brand && typeof brand === "object" ? Object.fromEntries(["primary", "secondary"].filter((k) => brand[k]).map((k) => [k, brand[k]])) : null,
    skin: skin || null,
    show: s,
  };
}

// An id nobody can guess: 20 letters and digits.
export function newCardId(rand = Math.random) {
  const abc = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  if (typeof crypto !== "undefined" && crypto.getRandomValues && rand === Math.random) {
    const a = new Uint32Array(20);
    crypto.getRandomValues(a);
    for (const x of a) out += abc[x % abc.length];
  } else for (let i = 0; i < 20; i++) out += abc[Math.floor(rand() * abc.length)];
  return out;
}
export const isCardId = (id) => typeof id === "string" && /^[A-Za-z0-9]{20}$/.test(id);

// The link for a card, next to the page it was made on (works on staging and live).
export function cardLink(id, loc) {
  const l = loc || (typeof location !== "undefined" ? location : { origin: "", pathname: "/" });
  return `${l.origin}${l.pathname.replace(/[^/]*$/, "")}basepath.html?card=${id}`;
}
export const cardIdFromSearch = (search) => {
  const m = /[?&]card=([A-Za-z0-9]{20})(?:&|$)/.exec(search || "");
  return m ? m[1] : null;
};

// "Make your own card" from inside Messenger, Facebook or Instagram (Dec 20): those apps open links in their own
// built-in browser, so Basepath opened there instead of in the player's app. On Android an intent:// link hands the
// page to the phone: the installed Basepath app opens if it covers that address, otherwise the phone's normal browser
// (where Basepath can be installed). iPhones have no way to do this, so they get the plain link.
export function openOutsideUrl(url, ua) {
  const agent = ua !== undefined ? ua : typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (!/Android/i.test(agent)) return url;
  const m = /^https:\/\/(.+)$/.exec(url);
  if (!m) return url;
  return `intent://${m[1]}#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}
// Messenger, Facebook and Instagram's built-in browsers, from their user agent.
export const inAppBrowser = (ua) => /FBAN|FBAV|FB_IAB|Instagram|Messenger/i.test(ua || (typeof navigator !== "undefined" ? navigator.userAgent : ""));
