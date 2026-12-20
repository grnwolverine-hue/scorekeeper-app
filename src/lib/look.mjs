// Look settings (Jamie, Dec 20): the page mode (dark / light) and the paid background skin.
// Saved on this device only (localStorage). Skins are a PREVIEW on staging: nothing is bought or owned yet,
// so any skin can be picked. Ownership, checkout and exports come later (claude/PAID_SKINS_PLAN_DEC20.md).
//
// A skin is a seamless 260 px tile drawn behind the page (the gaps between cards). Cards, the field and the
// pad stay solid. Each skin has a dark and a light tile; the one shown follows the mode.

export const LOOK_KEY = "dhq.look";
export const LOOK_MODES = Object.freeze(["dark", "light"]);
export const SKIN_TILE_PX = 260;

// The 5 launch packs, 5 skins each (Jamie, Dec 20). Files live in src/skins and are copied to <out>/skins.
export const SKIN_PACKS = Object.freeze([
  { id: "camo", name: "Camo", skins: [["woodland", "Woodland"], ["desert", "Desert"], ["digital", "Digital"], ["snow", "Snow"], ["tiger", "Tiger stripe"]] },
  { id: "print", name: "Animal Print", skins: [["leopard", "Leopard"], ["zebra", "Zebra"], ["tiger", "Tiger"], ["cheetah", "Cheetah"], ["giraffe", "Giraffe"]] },
  { id: "hide", name: "Animal Skin", skins: [["snakeskin", "Snakeskin"], ["crocodile", "Crocodile"], ["cowhide", "Cowhide"], ["ostrich", "Ostrich"], ["stingray", "Stingray"]] },
  { id: "wood", name: "Wood", skins: [["maple", "Maple"], ["ash", "Ash"], ["walnut", "Walnut"], ["cedar", "BC cedar"], ["barnwood", "Barnwood"]] },
  { id: "ballpark", name: "Ballpark", skins: [["infield", "Infield dirt"], ["raked", "Raked clay"], ["mow", "Mow stripes"], ["glove", "Glove leather"], ["stitching", "Ball stitching"]] },
].map((p) => ({ ...p, skins: p.skins.map(([key, name]) => ({ id: `${p.id}-${key}`, name, pack: p.id })) })));

export const ALL_SKINS = Object.freeze(SKIN_PACKS.flatMap((p) => p.skins));
export const isSkinId = (id) => ALL_SKINS.some((s) => s.id === id);

export const skinTileUrl = (id, mode = "dark") => `skins/${id}-${mode === "light" ? "light" : "dark"}.jpg`;
export const skinThumbUrl = (id) => `skins/${id}-thumb.png`;

export const DEFAULT_LOOK = Object.freeze({ mode: "dark", skin: null });

// Anything unknown falls back to the default, so a bad saved value can never break the page.
export function normalizeLook(v) {
  const o = v && typeof v === "object" ? v : {};
  return {
    mode: LOOK_MODES.includes(o.mode) ? o.mode : DEFAULT_LOOK.mode,
    skin: isSkinId(o.skin) ? o.skin : null,
  };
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

export function pageImageValue(look) {
  const l = normalizeLook(look);
  return l.skin ? `url("${skinTileUrl(l.skin, l.mode)}")` : "none";
}

// Writes the skin onto <html> and marks it with data-look-mode / data-skin for CSS and tests.
export function applyLookToPage(look, root) {
  const l = normalizeLook(look);
  const el = root || (typeof document !== "undefined" ? document.documentElement : null);
  if (el && el.style) {
    el.style.setProperty(PAGE_IMAGE_VAR, pageImageValue(l));
    if (el.setAttribute) {
      el.setAttribute("data-look-mode", l.mode);
      if (l.skin) el.setAttribute("data-skin", l.skin);
      else if (el.removeAttribute) el.removeAttribute("data-skin");
    }
  }
  return l;
}
