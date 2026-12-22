// Look settings (Jamie, Dec 20): the page mode (dark / light) and the paid background skin.
// Saved on this device only (localStorage). Since Dec 22 a skin is drawn only if the person owns it
// (Ballpark free for all; the rest bought or claimed, see Ownership below). claude/PAID_SKINS_PLAN_DEC20.md.
//
// A skin is a seamless 260 px tile drawn behind the page (the gaps between cards). Cards, the field and the
// pad stay solid. Each skin has a dark and a light tile; the one shown follows the mode.

export const LOOK_KEY = "dhq.look";
// Skins are on for staging only (Jamie, Dec 20: promote everything but the skin picker). The build sets __SKINS__;
// tests (plain node) see skins on. Off = no picker and no skin drawn, even if one was saved while trying staging
// (staging and live share this phone's storage).
/* global __SKINS__ */
export const SKINS_ON = typeof __SKINS__ === "undefined" ? true : __SKINS__ === true;
export const LOOK_MODES = Object.freeze(["dark", "light"]);
export const SKIN_TILE_PX = 260;

// The launch packs, 5 skins each (Jamie, Dec 20): Camo, Animal Print, Animal Skin, Wood, Ballpark, and Glove (light and dark). Files live in src/skins and are copied to <out>/skins.
export const SKIN_PACKS = Object.freeze([
  { id: "camo", name: "Camo", skins: [["woodland", "Woodland"], ["desert", "Desert"], ["digital", "Digital"], ["snow", "Snow"], ["tiger", "Tiger stripe"]] },
  { id: "print", name: "Animal Print", skins: [["leopard", "Leopard"], ["zebra", "Zebra"], ["tiger", "Tiger"], ["cheetah", "Cheetah"], ["giraffe", "Giraffe"]] },
  { id: "hide", name: "Animal Skin", skins: [["snakeskin", "Snakeskin"], ["crocodile", "Crocodile"], ["cowhide", "Cowhide"], ["ostrich", "Ostrich"], ["stingray", "Stingray"]] },
  { id: "wood", name: "Wood", skins: [["maple", "Maple"], ["ash", "Ash"], ["walnut", "Walnut"], ["cedar", "BC cedar"], ["barnwood", "Barnwood"]] },
  { id: "ballpark", name: "Ballpark", skins: [["infield", "Infield dirt"], ["raked", "Raked clay"], ["mow", "Mow stripes"], ["chainlink", "Chain-link"], ["stitching", "Ball stitching"]] },
  // Glove (Jamie, Dec 20): light and dark glove leathers, each laced in its own colour. Two packs of 5.
  { id: "glove-light", name: "Glove · Light leather", skins: [["tan", "Tan, red laces"], ["butterscotch", "Butterscotch, navy laces"], ["bone", "Bone, black laces"], ["saddle", "Saddle, green laces"], ["blonde", "Blonde, purple laces"]] },
  { id: "glove-dark", name: "Glove · Dark leather", skins: [["black", "Black, tan laces"], ["chocolate", "Chocolate, gold laces"], ["cordovan", "Cordovan, white laces"], ["navy", "Navy, orange laces"], ["walnut", "Walnut, sky laces"]] },
].map((p) => ({ ...p, skins: p.skins.map(([key, name]) => ({ id: `${p.id}-${key}`, name, pack: p.id })) })));

export const ALL_SKINS = Object.freeze(SKIN_PACKS.flatMap((p) => p.skins));
export const isSkinId = (id) => ALL_SKINS.some((s) => s.id === id);

export const skinTileUrl = (id, mode = "dark") => `skins/${id}-${mode === "light" ? "light" : "dark"}.jpg`;
export const skinThumbUrl = (id) => `skins/${id}-thumb.png`;

// Each area of the app keeps its own skin for dark mode and for light mode (Jamie, Dec 20: "light ball stitch and
// dark tiger print in BP, but light wood and dark grass in SK"). The mode itself is one switch for the phone.
export const LOOK_AREAS = Object.freeze([
  { id: "coach", name: "Scorekeeper" },
  { id: "player", name: "Basepath" },
  { id: "league", name: "League" },
  { id: "tournament", name: "Tournament" },
]);
const AREA_IDS = LOOK_AREAS.map((a) => a.id);
export const isLookArea = (a) => AREA_IDS.includes(a);
const emptySkins = () => Object.fromEntries(AREA_IDS.map((a) => [a, { dark: null, light: null }]));

export const DEFAULT_LOOK = Object.freeze({ mode: "dark", skins: emptySkins() });

// Anything unknown falls back to the default, so a bad saved value can never break the page.
// The first preview (Dec 20) saved one skin for everything: it becomes Scorekeeper's and Basepath's skin for that mode.
export function normalizeLook(v) {
  const o = v && typeof v === "object" ? v : {};
  const mode = LOOK_MODES.includes(o.mode) ? o.mode : DEFAULT_LOOK.mode;
  const skins = emptySkins();
  const src = o.skins && typeof o.skins === "object" ? o.skins : {};
  for (const a of AREA_IDS) for (const m of LOOK_MODES) {
    const id = src[a] && src[a][m];
    if (isSkinId(id)) skins[a][m] = id;
  }
  if (!o.skins && isSkinId(o.skin)) { skins.coach[mode] = o.skin; skins.player[mode] = o.skin; }
  return { mode, skins };
}

// ---- Ownership (Dec 22, Jamie): which skins this person may use ----
// Ballpark is free for everyone (starter pack). Everything else comes from users/{uid}.skins, written only by
// the Cloud Functions (purchase webhook, free-perk claim): { packs: [packId], singles: [skinId], perks: {...} }.
// KEEP IN SYNC with DA-functions functions/skins.js.
export const STARTER_PACKS = Object.freeze(["ballpark"]);
export const SKIN_PRICES = Object.freeze({ pack: 8, skin: 3 }); // CAD, one-time (Jamie, Dec 20)
export const packOfSkin = (id) => {
  const s = ALL_SKINS.find((x) => x.id === id);
  return s ? s.pack : null;
};
export function normalizeOwnership(v) {
  const o = v && typeof v === "object" ? v : {};
  const packIds = SKIN_PACKS.map((p) => p.id);
  const packs = Array.isArray(o.packs) ? o.packs.filter((p) => packIds.includes(p)) : [];
  const singles = Array.isArray(o.singles) ? o.singles.filter(isSkinId) : [];
  const p = o.perks && typeof o.perks === "object" ? o.perks : {};
  return {
    packs, singles,
    perks: {
      coachPack: packIds.includes(p.coachPack) ? p.coachPack : null,
      coachSkin: isSkinId(p.coachSkin) ? p.coachSkin : null,
      playerSkin: isSkinId(p.playerSkin) ? p.playerSkin : null,
    },
  };
}
export function ownsPackIn(own, packId) {
  const o = normalizeOwnership(own);
  return STARTER_PACKS.includes(packId) || o.packs.includes(packId) || o.perks.coachPack === packId;
}
export function ownsSkinIn(own, id) {
  const pack = packOfSkin(id);
  if (!pack) return false;
  const o = normalizeOwnership(own);
  return ownsPackIn(o, pack) || o.singles.includes(id) || o.perks.coachSkin === id || o.perks.playerSkin === id;
}
// The signed-in person's ownership, set by each app from their user doc (null until loaded / signed out).
let ownership = normalizeOwnership(null);
const ownershipListeners = new Set();
export function setSkinOwnership(v) {
  ownership = normalizeOwnership(v);
  ownershipListeners.forEach((fn) => { try { fn(ownership); } catch (e) { /* listener errors don't stop the rest */ } });
}
export const getSkinOwnership = () => ownership;
export function onSkinOwnership(fn) {
  ownershipListeners.add(fn);
  return () => ownershipListeners.delete(fn);
}
export const ownsSkin = (id) => ownsSkinIn(ownership, id);

// The skin showing in an area right now (follows the mode), or null. A picked skin that isn't owned
// (e.g. picked during the free staging preview) is not drawn.
export const skinFor = (look, area) => {
  if (!SKINS_ON) return null;
  const l = normalizeLook(look);
  const id = isLookArea(area) ? l.skins[area][l.mode] : null;
  return id && ownsSkin(id) ? id : null;
};

// A copy of look with one area's skin set for one mode (id null = no skin).
export function withSkin(look, area, mode, id) {
  const l = normalizeLook(look);
  if (!isLookArea(area) || !LOOK_MODES.includes(mode)) return l;
  l.skins[area][mode] = isSkinId(id) ? id : null;
  return l;
}

export function readLook(storage) {
  try {
    const s = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    const raw = s && s.getItem(LOOK_KEY);
    return normalizeLook(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_LOOK };
  }
}

export function writeLook(look, storage) {
  const l = normalizeLook(look);
  try {
    const s = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (s) s.setItem(LOOK_KEY, JSON.stringify(l));
  } catch {
    /* private mode or storage full: the look still applies for this visit */
  }
  return l;
}

// The page background behind the cards: the skin tile (if any) over the page colour.
// Root wrappers use PAGE_BACKGROUND; applyLookToPage sets --dhq-page-image.
export const PAGE_IMAGE_VAR = "--dhq-page-image";
export const pageBackground = (bgColour) => `var(${PAGE_IMAGE_VAR}, none) 0 0 / ${SKIN_TILE_PX}px ${SKIN_TILE_PX}px repeat, ${bgColour}`;

export function pageImageValue(look, area) {
  const l = normalizeLook(look);
  const id = skinFor(l, area);
  return id ? `url("${skinTileUrl(id, l.mode)}")` : "none";
}

// Writes the area's skin onto <html> and marks it with data-look-mode / data-skin for CSS and tests.
export function applyLookToPage(look, area, root) {
  const l = normalizeLook(look);
  const id = skinFor(l, area);
  const el = root || (typeof document !== "undefined" ? document.documentElement : null);
  if (el && el.style) {
    el.style.setProperty(PAGE_IMAGE_VAR, pageImageValue(l, area));
    // Tell the browser which mode the page is in, so Samsung Internet's and Chrome's own "dark mode for
    // websites" leave our colours alone instead of re-colouring them (Dec 21).
    el.style.colorScheme = l.mode;
    if (el.setAttribute) {
      el.setAttribute("data-look-mode", l.mode);
      if (id) el.setAttribute("data-skin", id);
      else if (el.removeAttribute) el.removeAttribute("data-skin");
    }
  }
  return l;
}
