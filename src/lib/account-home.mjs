// Account home on the Start screen (Dec 16, 2026; planned fix #1 on the pathways map).
// From the signed-in person's own user doc, list the passes they hold so each one opens its area directly.
// Only passes the person has (or had) are listed; an ended pass still opens its area, where they can renew.
import { passActive, coachTeamLimit, coveredTeamIds } from "./passes.mjs";

const tierName = (t) => (t === "pro" ? "Pro" : "Core");
const endedText = (p) => (p && p.expiresAt && typeof p.expiresAt === "string" ? `Ended ${p.expiresAt}` : "Not active");

// user: users/{uid} data. card: users/{uid}/public/coachPass (for the team count). extra: { ownedTournaments }.
// Returns rows: { area: "coach"|"player"|"league"|"tournament", title, detail, active }
export function accountPassRows(user, card, extra = {}, today) {
  const rows = [];
  const passes = (user && user.passes) || {};

  if (passes.coach) {
    const on = passActive(passes.coach, today);
    const covered = card ? coveredTeamIds(card).length : null;
    const limit = coachTeamLimit(passes.coach.tier);
    rows.push({
      area: "coach",
      title: `Coach ${tierName(passes.coach.tier)}`,
      detail: on ? (covered == null ? `Up to ${limit} teams` : `Covers ${covered} of ${limit} teams`) : endedText(passes.coach),
      active: on,
    });
  }

  const player = user && user.playerSubscriptionStatus
    ? { status: user.playerSubscriptionStatus, expiresAt: user.playerSubscriptionExpiresAt, promoExpiresAt: user.playerPromoExpiresAt }
    : null;
  if (player) {
    const on = passActive(player, today);
    rows.push({ area: "player", title: "Player Core", detail: on ? "Basepath" : endedText(player), active: on });
  }

  if (passes.league) {
    const on = passActive(passes.league, today);
    rows.push({ area: "league", title: `League ${tierName(passes.league.tier)}`, detail: on ? "Run your league" : endedText(passes.league), active: on });
  }

  const owned = Number(extra.ownedTournaments) || 0;
  if (passes.tournament || owned > 0) {
    const on = owned > 0 || passActive(passes.tournament, today);
    rows.push({
      area: "tournament",
      title: "Tournaments",
      detail: owned > 0 ? `${owned} tournament${owned > 1 ? "s" : ""}` : on ? "Create a tournament" : endedText(passes.tournament),
      active: on,
    });
  }
  return rows;
}
