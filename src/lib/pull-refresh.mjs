// Pull-down-to-refresh for the "Who's opening the app?" screen.
// The phone's own pull-to-refresh is turned off app-wide (it could wipe a game), so this screen,
// where no game is open yet, draws its own. Pure maths here; the touch handling is in Scorekeeper.

export const PULL_TRIGGER = 70; // px the content must move down before letting go reloads
export const PULL_MAX = 110; // px the content can move at most

// Finger travel -> how far the content moves (half speed, so it feels like a stretch), capped.
export function pullOffset(fingerDy) {
  if (!(fingerDy > 0)) return 0;
  return Math.min(PULL_MAX, Math.round(fingerDy * 0.5));
}

export const pullReady = (offset) => offset >= PULL_TRIGGER;

export function pullLabel(offset, refreshing) {
  if (refreshing) return "Refreshing…";
  return pullReady(offset) ? "Release to refresh" : "Pull to refresh";
}
