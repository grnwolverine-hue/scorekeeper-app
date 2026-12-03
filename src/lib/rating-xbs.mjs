// Rating engine tweak: which games' extra-base credits (XBS) count toward a player's rating.
// The engine only counted XBS from games where the player has a plate appearance inside the rating
// window. A courtesy runner can earn XBS in a game without batting, so also count XBS from any game
// at or after the start of the player's window (entries are in date order). With no plate
// appearances at all the window is "everything".
export function ratingGameSet(entries, id, windowEntries) {
  const set = new Set(windowEntries.map((m) => m.gameId));
  const start = windowEntries.length ? entries.indexOf(windowEntries[0]) : 0;
  entries.forEach((m, k) => { if (k >= start && m.xbs && m.xbs.includes(id)) set.add(m.gameId); });
  return set;
}
